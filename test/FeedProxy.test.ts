import { expect } from "chai";
import { ethers } from "hardhat";
import { loadFixture } from "@nomicfoundation/hardhat-toolbox/network-helpers";

describe("FeedProxy", function () {
  async function deployFeedProxyFixture() {
    const [owner, updater, other] = await ethers.getSigners();

    const FeedProxy = await ethers.getContractFactory("FeedProxy");
    const feedProxy = await FeedProxy.deploy(8, "ETH / USD", owner.address);

    return { feedProxy, owner, updater, other };
  }

  describe("Deployment", function () {
    it("Should set the correct decimals and description", async function () {
      const { feedProxy } = await loadFixture(deployFeedProxyFixture);

      expect(await feedProxy.decimals()).to.equal(8);
      expect(await feedProxy.description()).to.equal("ETH / USD");
    });

    it("Should set owner correctly", async function () {
      const { feedProxy, owner } = await loadFixture(deployFeedProxyFixture);

      expect(await feedProxy.owner()).to.equal(owner.address);
    });
  });

  describe("Update Feed", function () {
    it("Should allow owner to update feed", async function () {
      const { feedProxy, owner } = await loadFixture(deployFeedProxyFixture);

      const roundId = 1n;
      const answer = 200000000000n; // $2000 with 8 decimals
      const startedAt = Math.floor(Date.now() / 1000) - 60;
      const updatedAt = Math.floor(Date.now() / 1000);
      const answeredInRound = 1n;

      await expect(
        feedProxy.updateFeed(roundId, answer, startedAt, updatedAt, answeredInRound)
      )
        .to.emit(feedProxy, "FeedUpdated")
        .withArgs(roundId, answer, startedAt, updatedAt, answeredInRound);

      const latestData = await feedProxy.latestRoundData();
      expect(latestData[0]).to.equal(roundId);
      expect(latestData[1]).to.equal(answer);
    });

    it("Should allow updater to update feed", async function () {
      const { feedProxy, owner, updater } = await loadFixture(deployFeedProxyFixture);

      await feedProxy.setUpdater(updater.address);

      const roundId = 1n;
      const answer = 200000000000n;
      const startedAt = Math.floor(Date.now() / 1000) - 60;
      const updatedAt = Math.floor(Date.now() / 1000);
      const answeredInRound = 1n;

      await expect(
        feedProxy.connect(updater).updateFeed(roundId, answer, startedAt, updatedAt, answeredInRound)
      )
        .to.emit(feedProxy, "FeedUpdated");
    });

    it("Should reject updates from unauthorized addresses", async function () {
      const { feedProxy, other } = await loadFixture(deployFeedProxyFixture);

      const roundId = 1n;
      const answer = 200000000000n;
      const startedAt = Math.floor(Date.now() / 1000) - 60;
      const updatedAt = Math.floor(Date.now() / 1000);
      const answeredInRound = 1n;

      await expect(
        feedProxy.connect(other).updateFeed(roundId, answer, startedAt, updatedAt, answeredInRound)
      ).to.be.revertedWith("not authorized");
    });

    it("Should reject stale updates", async function () {
      const { feedProxy, owner } = await loadFixture(deployFeedProxyFixture);

      const roundId = 1n;
      const answer = 200000000000n;
      const startedAt = Math.floor(Date.now() / 1000) - 60;
      const updatedAt = Math.floor(Date.now() / 1000);
      const answeredInRound = 1n;

      await feedProxy.updateFeed(roundId, answer, startedAt, updatedAt, answeredInRound);

      // Try to update with same roundId and older updatedAt
      await expect(
        feedProxy.updateFeed(roundId, answer, startedAt, updatedAt - 10, answeredInRound)
      ).to.be.revertedWith("stale update");
    });

    it("Should accept newer rounds", async function () {
      const { feedProxy, owner } = await loadFixture(deployFeedProxyFixture);

      const roundId1 = 1n;
      const answer1 = 200000000000n;
      const startedAt1 = Math.floor(Date.now() / 1000) - 60;
      const updatedAt1 = Math.floor(Date.now() / 1000);
      const answeredInRound1 = 1n;

      await feedProxy.updateFeed(roundId1, answer1, startedAt1, updatedAt1, answeredInRound1);

      const roundId2 = 2n;
      const answer2 = 210000000000n;
      const startedAt2 = Math.floor(Date.now() / 1000) - 30;
      const updatedAt2 = Math.floor(Date.now() / 1000) + 10;
      const answeredInRound2 = 2n;

      await feedProxy.updateFeed(roundId2, answer2, startedAt2, updatedAt2, answeredInRound2);

      const latestData = await feedProxy.latestRoundData();
      expect(latestData[0]).to.equal(roundId2);
      expect(latestData[1]).to.equal(answer2);
    });
  });

  describe("AggregatorV3Interface Compatibility", function () {
    it("Should return correct latestRoundData format", async function () {
      const { feedProxy, owner } = await loadFixture(deployFeedProxyFixture);

      const roundId = 1n;
      const answer = 200000000000n;
      const startedAt = Math.floor(Date.now() / 1000) - 60;
      const updatedAt = Math.floor(Date.now() / 1000);
      const answeredInRound = 1n;

      await feedProxy.updateFeed(roundId, answer, startedAt, updatedAt, answeredInRound);

      const [retRoundId, retAnswer, retStartedAt, retUpdatedAt, retAnsweredInRound] =
        await feedProxy.latestRoundData();

      expect(retRoundId).to.equal(roundId);
      expect(retAnswer).to.equal(answer);
      expect(retStartedAt).to.equal(startedAt);
      expect(retUpdatedAt).to.equal(updatedAt);
      expect(retAnsweredInRound).to.equal(answeredInRound);
    });
  });
});


