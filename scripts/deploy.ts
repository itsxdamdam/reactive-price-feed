import { ethers } from "ethers";
import * as fs from "fs";
import * as path from "path";

async function main() {
  const [deployer] = await ethers.getSigners();
  console.log("Deploying contracts with account:", deployer.address);
  console.log("Account balance:", (await ethers.provider.getBalance(deployer.address)).toString());

  // Deploy FeedProxy
  const FeedProxyFactory = await ethers.getContractFactory("FeedProxy");
  
  // Example: ETH/USD feed parameters (adjust as needed)
  const decimals = 8;
  const description = "ETH / USD";
  
  const feedProxy = await FeedProxyFactory.deploy(decimals, description, deployer.address);
  await feedProxy.waitForDeployment();
  const feedProxyAddress = await feedProxy.getAddress();
  console.log("FeedProxy deployed to:", feedProxyAddress);

  // Deploy ReactiveDestination
  const ReactiveDestinationFactory = await ethers.getContractFactory("ReactiveDestination");
  
  // The authorized signer should be the address that will sign messages from the origin chain
  // For now, we'll use the deployer, but in production this should be a separate key
  const authorizedSigner = deployer.address; // TODO: Replace with actual signer address
  const domainName = "ReactivePriceFeed";
  const domainVersion = "1";
  
  const reactiveDestination = await ReactiveDestinationFactory.deploy(
    authorizedSigner,
    feedProxyAddress,
    domainName,
    domainVersion
  );
  await reactiveDestination.waitForDeployment();
  const reactiveDestinationAddress = await reactiveDestination.getAddress();
  console.log("ReactiveDestination deployed to:", reactiveDestinationAddress);

  // Set the ReactiveDestination as the updater for FeedProxy
  const setTx = await feedProxy.setUpdater(reactiveDestinationAddress);
  await setTx.wait();
  console.log("FeedProxy updater set to ReactiveDestination");

  // Save deployment addresses
  const deploymentInfo = {
    network: (await ethers.provider.getNetwork()).name,
    chainId: (await ethers.provider.getNetwork()).chainId.toString(),
    feedProxy: feedProxyAddress,
    reactiveDestination: reactiveDestinationAddress,
    authorizedSigner: authorizedSigner,
    domainName,
    domainVersion,
    deployer: deployer.address,
    timestamp: new Date().toISOString(),
  };

  const deploymentPath = path.join(__dirname, "..", "deployments.json");
  fs.writeFileSync(deploymentPath, JSON.stringify(deploymentInfo, null, 2));
  console.log("Deployment info saved to:", deploymentPath);

  console.log("\n=== Deployment Summary ===");
  console.log("FeedProxy:", feedProxyAddress);
  console.log("ReactiveDestination:", reactiveDestinationAddress);
  console.log("Authorized Signer:", authorizedSigner);
  console.log("Domain Name:", domainName);
  console.log("Domain Version:", domainVersion);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });


