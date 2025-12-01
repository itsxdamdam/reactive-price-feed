import { ethers } from "ethers";
import { signPriceFeedMessage, createDomain, splitSignature, PriceFeedMessage, EIP712Domain } from "./signer";

/**
 * AggregatorV3Interface ABI for reading Chainlink price feeds
 */
const AGGREGATOR_V3_ABI = [
  "function latestRoundData() external view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function getRoundData(uint80 _roundId) external view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
  "function decimals() external view returns (uint8)",
  "function description() external view returns (string)",
  "event AnswerUpdated(int256 indexed current, uint256 indexed roundId, uint256 updatedAt)",
  "event NewRound(uint256 indexed roundId, address indexed startedBy)",
];

export interface WatcherConfig {
  originRpcUrl: string;
  originFeedAddress: string;
  destinationChainId: bigint;
  destinationContract: string;
  signerPrivateKey: string;
  domainName: string;
  domainVersion: string;
  pollIntervalMs?: number; // Optional: for polling mode
}

export class ChainlinkFeedWatcher {
  private originProvider: ethers.Provider;
  private feedContract: ethers.Contract;
  private signer: ethers.Wallet;
  private domain: EIP712Domain;
  private config: WatcherConfig;
  private lastProcessedRound: bigint = 0n;
  private nonce: bigint = 0n;
  private pollInterval?: ReturnType<typeof setInterval>;

  constructor(config: WatcherConfig) {
    this.config = config;
    this.originProvider = new ethers.JsonRpcProvider(config.originRpcUrl);
    this.signer = new ethers.Wallet(config.signerPrivateKey, this.originProvider);
    
    this.feedContract = new ethers.Contract(
      config.originFeedAddress,
      AGGREGATOR_V3_ABI,
      this.originProvider
    );

    this.domain = createDomain(
      config.domainName,
      config.domainVersion,
      config.destinationChainId,
      config.destinationContract
    );
  }

  /**
   * Fetches the latest round data from the Chainlink feed
   */
  async fetchLatestRoundData(): Promise<{
    roundId: bigint;
    answer: bigint;
    startedAt: bigint;
    updatedAt: bigint;
    answeredInRound: bigint;
    decimals: number;
    description: string;
  }> {
    const [roundData, decimals, description] = await Promise.all([
      this.feedContract.latestRoundData(),
      this.feedContract.decimals(),
      this.feedContract.description(),
    ]);

    return {
      roundId: roundData.roundId,
      answer: roundData.answer,
      startedAt: roundData.startedAt,
      updatedAt: roundData.updatedAt,
      answeredInRound: roundData.answeredInRound,
      decimals: Number(decimals),
      description,
    };
  }

  /**
   * Creates and signs a price feed message
   */
  async createSignedMessage(roundData: {
    roundId: bigint;
    answer: bigint;
    startedAt: bigint;
    updatedAt: bigint;
    answeredInRound: bigint;
    decimals: number;
    description: string;
  }): Promise<{ message: PriceFeedMessage; signature: string; v: number; r: string; s: string }> {
    const message: PriceFeedMessage = {
      feedAddress: this.config.originFeedAddress,
      decimals: roundData.decimals,
      description: roundData.description,
      roundId: roundData.roundId,
      answer: roundData.answer,
      updatedAt: roundData.updatedAt,
      chainId: this.config.destinationChainId,
      nonce: this.nonce,
    };

    const signature = await signPriceFeedMessage(this.signer, this.domain, message);
    const { v, r, s } = splitSignature(signature);

    return { message, signature, v, r, s };
  }

  /**
   * Processes a new round and creates a signed message
   */
  async processNewRound(): Promise<{
    message: PriceFeedMessage;
    signature: string;
    v: number;
    r: string;
    s: string;
  } | null> {
    try {
      const roundData = await this.fetchLatestRoundData();

      // Only process if this is a new round
      if (roundData.roundId <= this.lastProcessedRound) {
        return null;
      }

      const signed = await this.createSignedMessage(roundData);
      this.lastProcessedRound = roundData.roundId;
      this.nonce++;

      console.log(`New round detected: ${roundData.roundId}, Answer: ${roundData.answer}`);
      return signed;
    } catch (error) {
      console.error("Error processing round:", error);
      return null;
    }
  }

  /**
   * Start watching for AnswerUpdated events
   */
  async startEventWatcher(
    onNewRound: (signed: { message: PriceFeedMessage; signature: string; v: number; r: string; s: string }) => void
  ): Promise<void> {
    console.log(`Watching for AnswerUpdated events on feed ${this.config.originFeedAddress}`);

    this.feedContract.on("AnswerUpdated", async (current: bigint, roundId: bigint, updatedAt: bigint) => {
      console.log(`AnswerUpdated event: roundId=${roundId}, answer=${current}, updatedAt=${updatedAt}`);
      
      // Fetch full round data
      const roundData = await this.fetchLatestRoundData();
      
      if (roundData.roundId > this.lastProcessedRound) {
        const signed = await this.createSignedMessage(roundData);
        this.lastProcessedRound = roundData.roundId;
        this.nonce++;
        onNewRound(signed);
      }
    });
  }

  /**
   * Start polling for new rounds at regular intervals
   */
  startPolling(
    onNewRound: (signed: { message: PriceFeedMessage; signature: string; v: number; r: string; s: string }) => void,
    intervalMs: number = this.config.pollIntervalMs || 60000
  ): void {
    console.log(`Starting polling every ${intervalMs}ms`);

    const poll = async () => {
      const signed = await this.processNewRound();
      if (signed) {
        onNewRound(signed);
      }
    };

    // Poll immediately
    poll();

    // Then poll at intervals
    this.pollInterval = setInterval(poll, intervalMs);
  }

  /**
   * Stop polling
   */
  stopPolling(): void {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.pollInterval = undefined;
    }
  }

  /**
   * Get the current nonce (useful for syncing with destination contract)
   */
  getNonce(): bigint {
    return this.nonce;
  }

  /**
   * Set the nonce (useful for syncing with destination contract)
   */
  setNonce(nonce: bigint): void {
    this.nonce = nonce;
  }
}

