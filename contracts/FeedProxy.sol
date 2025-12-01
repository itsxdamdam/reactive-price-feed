// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

interface AggregatorV3Interface {
  function decimals() external view returns (uint8);
  function description() external view returns (string memory);
  function latestRoundData() external view returns (
    uint80 roundId,
    int256 answer,
    uint256 startedAt,
    uint256 updatedAt,
    uint80 answeredInRound
  );
}

contract FeedProxy {
    // stored feed metadata
    uint80 public roundId;
    int256 public answer;
    uint256 public startedAt;
    uint256 public updatedAt;
    uint80 public answeredInRound;
    uint8 public decimalsValue;
    string public descriptionValue;

    address public owner;
    address public updater; // Reactive destination contract or admin

    event FeedUpdated(uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);

    modifier onlyUpdater() {
        require(msg.sender == updater || msg.sender == owner, "not authorized");
        _;
    }

    constructor(uint8 _decimals, string memory _description, address _owner) {
        decimalsValue = _decimals;
        descriptionValue = _description;
        owner = _owner;
        updater = _owner;
    }

    function setUpdater(address _updater) external {
        require(msg.sender == owner, "only owner");
        updater = _updater;
    }

    function updateFeed(
        uint80 _roundId,
        int256 _answer,
        uint256 _startedAt,
        uint256 _updatedAt,
        uint80 _answeredInRound
    ) external onlyUpdater {
        // monotonicity check: only accept newer rounds
        require(_roundId > roundId || (_roundId == roundId && _updatedAt > updatedAt), "stale update");

        roundId = _roundId;
        answer = _answer;
        startedAt = _startedAt;
        updatedAt = _updatedAt;
        answeredInRound = _answeredInRound;

        emit FeedUpdated(_roundId, _answer, _startedAt, _updatedAt, _answeredInRound);
    }

    // AggregatorV3Interface compatible getter
    function latestRoundData() external view returns (
        uint80,
        int256,
        uint256,
        uint256,
        uint80
    ) {
        return (roundId, answer, startedAt, updatedAt, answeredInRound);
    }

    function decimals() external view returns (uint8) {
        return decimalsValue;
    }

    function description() external view returns (string memory) {
        return descriptionValue;
    }
}
