import { ethers } from "ethers";
import { ChainlinkFeedWatcher, WatcherConfig } from "../src/origin-watcher/watcher";
import { PriceFeedMessage } from "../src/origin-watcher/signer";
import * as fs from "fs";
import * as path from "path";

async function main() {
  // Load deployment info to get destination contract address
  const deploymentPath = path.join(__dirname, "..", "deployments.json");
  if (!fs.existsSync(deploymentPath)) {
    throw new Error("deployments.json not found. Please deploy contracts first.");
  }
  const deployment = JSON.parse(fs.readFileSync(deploymentPath, "utf-8"));

  // Configuration from environment or command line args
  const originRpcUrl = process.env.ORIGIN_RPC_URL || "http://localhost:8545";
  const originFeedAddress = process.env.ORIGIN_FEED_ADDRESS || "";
  const signerPrivateKey = process.env.SIGNER_PRIVATE_KEY || "";
  const destinationRpcUrl = process.env.DESTINATION_RPC_URL || "http://localhost:8545";
  const destinationChainId = BigInt(process.env.DESTINATION_CHAIN_ID || deployment.chainId || "31337");

  if (!originFeedAddress) {
    throw new Error("ORIGIN_FEED_ADDRESS environment variable is required");
  }
  if (!signerPrivateKey) {
    throw new Error("SIGNER_PRIVATE_KEY environment variable is required");
  }

  // Create watcher
  const watcherConfig: WatcherConfig = {
    originRpcUrl,
    originFeedAddress,
    destinationChainId,
    destinationContract: deployment.reactiveDestination,
    signerPrivateKey,
    domainName: deployment.domainName,
    domainVersion: deployment.domainVersion,
    pollIntervalMs: 60000, // Poll every minute
  };

  const watcher = new ChainlinkFeedWatcher(watcherConfig);

  // Connect to destination chain
  const destinationProvider = new ethers.JsonRpcProvider(destinationRpcUrl);
  const destinationContract = new ethers.Contract(
    deployment.reactiveDestination,
    [
      "function processMessage(address feedAddress, uint8 decimalsValue, string memory descriptionValue, uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound, uint8 v, bytes32 r, bytes32 s) external",
      "function getNonce() external view returns (uint256)",
    ],
    destinationProvider
  );

  // Sync nonce with destination contract
  try {
    const currentNonce = await destinationContract.getNonce();
    watcher.setNonce(BigInt(currentNonce.toString()));
    console.log("Synced nonce with destination:", currentNonce.toString());
  } catch (error) {
    console.warn("Could not sync nonce, starting from 0:", error);
  }

  // Handler for new rounds
  const handleNewRound = async (signed: {
    message: PriceFeedMessage;
    signature: string;
    v: number;
    r: string;
    s: string;
  }) => {
    console.log("\n=== New Round Detected ===");
    console.log("Round ID:", signed.message.roundId.toString());
    console.log("Answer:", signed.message.answer.toString());
    console.log("Updated At:", signed.message.updatedAt.toString());

    // Fetch full round data including startedAt and answeredInRound
    const roundData = await watcher.fetchLatestRoundData();

    // If we have a signer on destination chain, submit the transaction
    if (process.env.DESTINATION_PRIVATE_KEY) {
      const destinationSigner = new ethers.Wallet(process.env.DESTINATION_PRIVATE_KEY, destinationProvider);
      const contractWithSigner = destinationContract.connect(destinationSigner);

      try {
        console.log("Submitting message to destination chain...");
        const tx = await contractWithSigner.processMessage(
          signed.message.feedAddress,
          signed.message.decimals,
          signed.message.description,
          signed.message.roundId,
          signed.message.answer,
          roundData.startedAt,
          signed.message.updatedAt,
          roundData.answeredInRound,
          signed.v,
          signed.r,
          signed.s
        );
        console.log("Transaction hash:", tx.hash);
        const receipt = await tx.wait();
        console.log("Transaction confirmed in block:", receipt.blockNumber);
      } catch (error: any) {
        console.error("Error submitting message:", error.message);
      }
    } else {
      console.log("DESTINATION_PRIVATE_KEY not set. Message signed but not submitted.");
      console.log("You can manually submit this message using the signature data above.");
      console.log("Round data:", {
        roundId: roundData.roundId.toString(),
        answer: roundData.answer.toString(),
        startedAt: roundData.startedAt.toString(),
        updatedAt: roundData.updatedAt.toString(),
        answeredInRound: roundData.answeredInRound.toString(),
      });
    }
  };

  // Start watching (choose one method)
  const mode = process.env.WATCH_MODE || "poll"; // "poll" or "event"

  if (mode === "event") {
    console.log("Starting event-based watcher...");
    await watcher.startEventWatcher(handleNewRound);
    console.log("Watcher started. Press Ctrl+C to stop.");
  } else {
    console.log("Starting polling watcher...");
    watcher.startPolling(handleNewRound);
    console.log("Watcher started. Press Ctrl+C to stop.");
  }

  // Keep process alive
  process.on("SIGINT", () => {
    console.log("\nStopping watcher...");
    watcher.stopPolling();
    process.exit(0);
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

