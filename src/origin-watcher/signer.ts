import { ethers } from "ethers";

/**
 * EIP-712 Domain and Message Types for cross-chain price feed messages
 */
export interface PriceFeedMessage {
  feedAddress: string;
  decimals: number;
  description: string;
  roundId: bigint;
  answer: bigint;
  updatedAt: bigint;
  chainId: bigint;
  nonce: bigint;
}

export interface EIP712Domain {
  name: string;
  version: string;
  chainId: bigint;
  verifyingContract: string;
}

/**
 * Creates an EIP-712 domain separator
 */
export function createDomain(
  name: string,
  version: string,
  chainId: bigint,
  verifyingContract: string
): EIP712Domain {
  return {
    name,
    version,
    chainId,
    verifyingContract,
  };
}

/**
 * Signs a price feed message using EIP-712
 */
export async function signPriceFeedMessage(
  signer: ethers.Signer,
  domain: EIP712Domain,
  message: PriceFeedMessage
): Promise<string> {
  const types = {
    EIP712Domain: [
      { name: "name", type: "string" },
      { name: "version", type: "string" },
      { name: "chainId", type: "uint256" },
      { name: "verifyingContract", type: "address" },
    ],
    PriceFeedMessage: [
      { name: "feedAddress", type: "address" },
      { name: "decimals", type: "uint8" },
      { name: "description", type: "string" },
      { name: "roundId", type: "uint80" },
      { name: "answer", type: "int256" },
      { name: "updatedAt", type: "uint256" },
      { name: "chainId", type: "uint256" },
      { name: "nonce", type: "uint256" },
    ],
  };

  const signature = await signer.signTypedData(domain, { PriceFeedMessage: types.PriceFeedMessage }, message);
  return signature;
}

/**
 * Splits a signature into v, r, s components
 */
export function splitSignature(signature: string): { v: number; r: string; s: string } {
  const sig = ethers.Signature.from(signature);
  return {
    v: sig.v!,
    r: sig.r,
    s: sig.s,
  };
}


