# Reactive Price Feed

A cross-chain Chainlink price feed mirroring solution that enables applications to consume Chainlink price data on chains where native feeds are not available.

## Overview

This project implements a system to mirror official Chainlink Price Feeds from an origin chain to a destination chain. The destination chain exposes a read interface compatible with `AggregatorV3Interface`, allowing existing applications to consume price data seamlessly.

## Architecture

### Components

1. **FeedProxy** (`contracts/FeedProxy.sol`)
   - Stores price feed data (roundId, answer, timestamps, etc.)
   - Exposes `AggregatorV3Interface` compatible functions
   - Can be updated by authorized contracts

2. **ReactiveDestination** (`contracts/ReactiveDestination.sol`)
   - Receives and verifies signed cross-chain messages
   - Updates FeedProxy with validated price data
   - Uses EIP-712 for message signing and verification

3. **Origin Watcher** (`src/origin-watcher/`)
   - Monitors Chainlink feeds on the origin chain
   - Reads feed data using `latestRoundData()` or `getRoundData()`
   - Can subscribe to on-chain events or poll at intervals
   - Signs and sends cross-chain messages

## Features

- ✅ AggregatorV3Interface compatibility
- ✅ EIP-712 signed messages for security
- ✅ Replay attack prevention
- ✅ Event-based and polling monitoring modes
- ✅ Monotonicity checks (only accepts newer rounds)
- ✅ Comprehensive test coverage

## Installation

```bash
npm install
```

## Configuration

Create a `.env` file with the following variables:

```env
# Origin Chain (where Chainlink feed exists)
ORIGIN_RPC_URL=https://eth-mainnet.g.alchemy.com/v2/YOUR_KEY
ORIGIN_FEED_ADDRESS=0x5f4eC3Df9cbd43714FE2740f5E3616155c5b8419  # ETH/USD example

# Destination Chain (where FeedProxy is deployed)
DESTINATION_RPC_URL=https://polygon-mainnet.g.alchemy.com/v2/YOUR_KEY
DESTINATION_CHAIN_ID=137

# Signer (private key that will sign messages)
SIGNER_PRIVATE_KEY=0x...

# Optional: For auto-submitting messages
DESTINATION_PRIVATE_KEY=0x...

# Optional: Watcher mode (poll or event)
WATCH_MODE=poll
```

## Usage

### 1. Deploy Contracts

Deploy FeedProxy and ReactiveDestination to the destination chain:

```bash
npx hardhat run scripts/deploy.ts --network <network>
```

This will:
- Deploy FeedProxy with specified decimals and description
- Deploy ReactiveDestination with authorized signer
- Link them together
- Save deployment addresses to `deployments.json`

### 2. Start Origin Watcher

Monitor the origin chain and send signed messages:

```bash
npm run watch
```

Or manually:

```bash
ts-node scripts/submitOriginMessage.ts
```

The watcher will:
- Monitor the Chainlink feed on the origin chain
- Detect new rounds (via events or polling)
- Sign messages using EIP-712
- Optionally submit them to the destination chain

### 3. Consume Price Data

Applications can now read price data from FeedProxy:

```solidity
import "./FeedProxy.sol";

contract MyContract {
    FeedProxy public priceFeed;
    
    function getPrice() external view returns (int256) {
        (, int256 price, , , ) = priceFeed.latestRoundData();
        return price;
    }
}
```

## Testing

Run the test suite:

```bash
npm test
```

Tests cover:
- FeedProxy functionality and AggregatorV3Interface compatibility
- ReactiveDestination message verification
- End-to-end flow from origin to destination
- Security checks (replay prevention, signature verification)

## Message Format

Cross-chain messages follow EIP-712 structure:

```
PriceFeedMessage(
  address feedAddress,
  uint8 decimals,
  string description,
  uint80 roundId,
  int256 answer,
  uint256 updatedAt,
  uint256 chainId,
  uint256 nonce
)
```

## Security Considerations

1. **Authorized Signer**: The private key used to sign messages must be kept secure. Only the authorized signer address can create valid messages.

2. **Replay Prevention**: 
   - Nonce-based protection prevents message replay
   - Round ID tracking prevents duplicate round processing

3. **Monotonicity**: FeedProxy only accepts newer rounds or updates with newer timestamps

4. **Signature Verification**: All messages are verified using EIP-712 standard

## Development

### Compile Contracts

```bash
npx hardhat compile
```

### Run Tests

```bash
npx hardhat test
```

### Clean Build Artifacts

```bash
npm run clean
```

## License

MIT


