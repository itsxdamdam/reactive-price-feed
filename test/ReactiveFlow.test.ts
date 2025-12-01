import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";
import { signPriceFeedMessage, createDomain, splitSignature } from "../src/origin-watcher/signer";

describe("ReactiveFlow", function () {
  async function deployContractsFixture() {
    const [owner, signer, other] = await ethers.getSigners();

    // Deploy FeedProxy
    const FeedProxy = await ethers.getContractFactory("FeedProxy");
    const feedProxy = await FeedProxy.deploy(8, "ETH / USD", owner.address);

    // Deploy ReactiveDestination
    const ReactiveDestination = await ethers.getContractFactory("ReactiveDestination");
    const reactiveDestination = await ReactiveDestination.deploy(
      signer.address,
      await feedProxy.getAddress(),
      "ReactivePriceFeed",
      "1"
    );

    // Set ReactiveDestination as updater
    await feedProxy.setUpdater(await reactiveDestination.getAddress());

    return { feedProxy, reactiveDestination, owner, signer, other };
  }

  describe("Message Processing", function () {
    it("Should process a valid signed message and update FeedProxy", async function () {
      const { feedProxy, reactiveDestination, signer } = await loadFixture(deployContractsFixture);

      const feedAddress = "0x1234567890123456789012345678901234567890";
      const decimals = 8;
      const description = "ETH / USD";
      const roundId = 1n;
      const answer = 200000000000n; // $2000
      const startedAt = Math.floor(Date.now() / 1000) - 60;
      const updatedAt = Math.floor(Date.now() / 1000);
      const answeredInRound = 1n;

      // Get current nonce
      const nonce = await reactiveDestination.getNonce();
      const chainId = (await ethers.provider.getNetwork()).chainId;

      // Create domain
      const domain = createDomain(
        "ReactivePriceFeed",
        "1",
        BigInt(chainId),
        await reactiveDestination.getAddress()
      );

      // Create and sign message
      const message = {
        feedAddress,
        decimals,
        description,
        roundId,
        answer,
        updatedAt: BigInt(updatedAt),
        chainId: BigInt(chainId),
        nonce: BigInt(nonce.toString()),
      };

      const signature = await signPriceFeedMessage(signer, domain, message);
      const { v, r, s } = splitSignature(signature);

      // Process message
      await expect(
        reactiveDestination.processMessage(
          feedAddress,
          decimals,
          description,
          roundId,
          answer,
          startedAt,
          updatedAt,
          answeredInRound,
          v,
          r,
          s
        )
      )
        .to.emit(reactiveDestination, "MessageProcessed")
        .withArgs(feedAddress, roundId, answer, updatedAt)
        .and.to.emit(feedProxy, "FeedUpdated");

      // Verify FeedProxy was updated
      const latestData = await feedProxy.latestRoundData();
      expect(latestData[0]).to.equal(roundId);
      expect(latestData[1]).to.equal(answer);
    });

    it("Should reject message with invalid signature", async function () {
      const { reactiveDestination, other } = await loadFixture(deployContractsFixture);

      const feedAddress = "0x1234567890123456789012345678901234567890";
      const decimals = 8;
      const description = "ETH / USD";
      const roundId = 1n;
      const answer = 200000000000n;
      const startedAt = Math.floor(Date.now() / 1000) - 60;
      const updatedAt = Math.floor(Date.now() / 1000);
      const answeredInRound = 1n;

      // Use invalid signature (wrong signer)
      const v = 27;
      const r = "0x" + "1".repeat(64);
      const s = "0x" + "2".repeat(64);

      await expect(
        reactiveDestination.processMessage(
          feedAddress,
          decimals,
          description,
          roundId,
          answer,
          startedAt,
          updatedAt,
          answeredInRound,
          v,
          r,
          s
        )
      ).to.be.revertedWith("invalid signature");
    });

    it("Should reject duplicate round processing", async function () {
      const { reactiveDestination, signer } = await loadFixture(deployContractsFixture);

      const feedAddress = "0x1234567890123456789012345678901234567890";
      const decimals = 8;
      const description = "ETH / USD";
      const roundId = 1n;
      const answer = 200000000000n;
      const startedAt = Math.floor(Date.now() / 1000) - 60;
      const updatedAt = Math.floor(Date.now() / 1000);
      const answeredInRound = 1n;

      const chainId = (await ethers.provider.getNetwork()).chainId;
      const domain = createDomain(
        "ReactivePriceFeed",
        "1",
        BigInt(chainId),
        await reactiveDestination.getAddress()
      );

      // Process first message
      let nonce = await reactiveDestination.getNonce();
      const message1 = {
        feedAddress,
        decimals,
        description,
        roundId,
        answer,
        updatedAt: BigInt(updatedAt),
        chainId: BigInt(chainId),
        nonce: BigInt(nonce.toString()),
      };

      const signature1 = await signPriceFeedMessage(signer, domain, message1);
      const { v: v1, r: r1, s: s1 } = splitSignature(signature1);

      await reactiveDestination.processMessage(
        feedAddress,
        decimals,
        description,
        roundId,
        answer,
        startedAt,
        updatedAt,
        answeredInRound,
        v1,
        r1,
        s1
      );

      // Try to process same round again
      nonce = await reactiveDestination.getNonce();
      const message2 = {
        ...message1,
        nonce: BigInt(nonce.toString()),
      };

      const signature2 = await signPriceFeedMessage(signer, domain, message2);
      const { v: v2, r: r2, s: s2 } = splitSignature(signature2);

      await expect(
        reactiveDestination.processMessage(
          feedAddress,
          decimals,
          description,
          roundId,
          answer,
          startedAt,
          updatedAt,
          answeredInRound,
          v2,
          r2,
          s2
        )
      ).to.be.revertedWith("round already processed");
    });

    it("Should increment nonce after processing", async function () {
      const { reactiveDestination, signer } = await loadFixture(deployContractsFixture);

      const initialNonce = await reactiveDestination.getNonce();
      expect(initialNonce).to.equal(0n);

      const feedAddress = "0x1234567890123456789012345678901234567890";
      const decimals = 8;
      const description = "ETH / USD";
      const roundId = 1n;
      const answer = 200000000000n;
      const startedAt = Math.floor(Date.now() / 1000) - 60;
      const updatedAt = Math.floor(Date.now() / 1000);
      const answeredInRound = 1n;

      const chainId = (await ethers.provider.getNetwork()).chainId;
      const domain = createDomain(
        "ReactivePriceFeed",
        "1",
        BigInt(chainId),
        await reactiveDestination.getAddress()
      );

      const nonce = await reactiveDestination.getNonce();
      const message = {
        feedAddress,
        decimals,
        description,
        roundId,
        answer,
        updatedAt: BigInt(updatedAt),
        chainId: BigInt(chainId),
        nonce: BigInt(nonce.toString()),
      };

      const signature = await signPriceFeedMessage(signer, domain, message);
      const { v, r, s } = splitSignature(signature);

      await reactiveDestination.processMessage(
        feedAddress,
        decimals,
        description,
        roundId,
        answer,
        startedAt,
        updatedAt,
        answeredInRound,
        v,
        r,
        s
      );

      const newNonce = await reactiveDestination.getNonce();
      expect(newNonce).to.equal(1n);
    });
  });

  describe("FeedProxy Integration", function () {
    it("Should maintain AggregatorV3Interface compatibility after update", async function () {
      const { feedProxy, reactiveDestination, signer } = await loadFixture(deployContractsFixture);

      const feedAddress = "0x1234567890123456789012345678901234567890";
      const decimals = 8;
      const description = "ETH / USD";
      const roundId = 1n;
      const answer = 200000000000n;
      const startedAt = Math.floor(Date.now() / 1000) - 60;
      const updatedAt = Math.floor(Date.now() / 1000);
      const answeredInRound = 1n;

      const chainId = (await ethers.provider.getNetwork()).chainId;
      const domain = createDomain(
        "ReactivePriceFeed",
        "1",
        BigInt(chainId),
        await reactiveDestination.getAddress()
      );

      const nonce = await reactiveDestination.getNonce();
      const message = {
        feedAddress,
        decimals,
        description,
        roundId,
        answer,
        updatedAt: BigInt(updatedAt),
        chainId: BigInt(chainId),
        nonce: BigInt(nonce.toString()),
      };

      const signature = await signPriceFeedMessage(signer, domain, message);
      const { v, r, s } = splitSignature(signature);

      await reactiveDestination.processMessage(
        feedAddress,
        decimals,
        description,
        roundId,
        answer,
        startedAt,
        updatedAt,
        answeredInRound,
        v,
        r,
        s
      );

      // Verify AggregatorV3Interface compatibility
      const [retRoundId, retAnswer, retStartedAt, retUpdatedAt, retAnsweredInRound] =
        await feedProxy.latestRoundData();

      expect(retRoundId).to.equal(roundId);
      expect(retAnswer).to.equal(answer);
      expect(retStartedAt).to.equal(startedAt);
      expect(retUpdatedAt).to.equal(updatedAt);
      expect(retAnsweredInRound).to.equal(answeredInRound);
      expect(await feedProxy.decimals()).to.equal(decimals);
      expect(await feedProxy.description()).to.equal(description);
    });
  });
});


