// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "./FeedProxy.sol";

/**
 * @title ReactiveDestination
 * @notice Receives and verifies signed cross-chain price feed messages,
 *         then updates the FeedProxy with the latest data
 */
contract ReactiveDestination {
    // EIP-712 Domain Separator
    bytes32 public immutable DOMAIN_SEPARATOR;
    bytes32 public constant MESSAGE_TYPEHASH = keccak256(
        "PriceFeedMessage(address feedAddress,uint8 decimals,string description,uint80 roundId,int256 answer,uint256 updatedAt,uint256 chainId,uint256 nonce)"
    );
    
    address public immutable authorizedSigner;
    address public feedProxy;
    
    uint256 public nonce;
    mapping(bytes32 => bool) public processedRounds; // Prevent replay attacks (feedAddress + roundId)
    
    event MessageProcessed(
        address indexed feedAddress,
        uint80 roundId,
        int256 answer,
        uint256 updatedAt
    );
    
    event FeedProxyUpdated(address indexed newFeedProxy);
    
    constructor(
        address _authorizedSigner,
        address _feedProxy,
        string memory _name,
        string memory _version
    ) {
        authorizedSigner = _authorizedSigner;
        feedProxy = _feedProxy;
        
        // Build EIP-712 domain separator
        DOMAIN_SEPARATOR = keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256(bytes(_name)),
                keccak256(bytes(_version)),
                block.chainid,
                address(this)
            )
        );
    }
    
    /**
     * @notice Update the FeedProxy address
     */
    function setFeedProxy(address _feedProxy) external {
        require(msg.sender == authorizedSigner, "only authorized signer");
        feedProxy = _feedProxy;
        emit FeedProxyUpdated(_feedProxy);
    }
    
    /**
     * @notice Process a signed price feed message and update the FeedProxy
     * @param feedAddress The address of the source Chainlink feed on origin chain
     * @param decimalsValue The decimals of the price feed
     * @param descriptionValue The description of the price feed
     * @param roundId The round ID from the origin chain
     * @param answer The price answer
     * @param startedAt When the round started
     * @param updatedAt When the round was updated
     * @param answeredInRound The round ID in which the answer was computed
     * @param v, r, s ECDSA signature components
     */
    function processMessage(
        address feedAddress,
        uint8 decimalsValue,
        string memory descriptionValue,
        uint80 roundId,
        int256 answer,
        uint256 startedAt,
        uint256 updatedAt,
        uint80 answeredInRound,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external {
        // Prevent replay attacks - ensure this round hasn't been processed
        // Use feedAddress + roundId as unique identifier to support multiple feeds
        bytes32 roundKey = keccak256(abi.encodePacked(feedAddress, roundId));
        require(!processedRounds[roundKey], "round already processed");
        
        // Build the message hash according to EIP-712
        bytes32 structHash = keccak256(
            abi.encode(
                MESSAGE_TYPEHASH,
                feedAddress,
                decimalsValue,
                keccak256(bytes(descriptionValue)),
                roundId,
                answer,
                updatedAt,
                block.chainid,
                nonce
            )
        );
        
        bytes32 hash = keccak256(
            abi.encodePacked("\x19\x01", DOMAIN_SEPARATOR, structHash)
        );
        
        // Recover signer
        address signer = ecrecover(hash, v, r, s);
        require(signer == authorizedSigner, "invalid signature");
        
        // Mark round as processed
        processedRounds[roundKey] = true;
        nonce++;
        
        // Update the FeedProxy
        FeedProxy(feedProxy).updateFeed(
            roundId,
            answer,
            startedAt,
            updatedAt,
            answeredInRound
        );
        
        emit MessageProcessed(feedAddress, roundId, answer, updatedAt);
    }
    
    /**
     * @notice Get the current nonce for message signing
     */
    function getNonce() external view returns (uint256) {
        return nonce;
    }
}

