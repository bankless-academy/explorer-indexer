import { readFileSync } from 'node:fs';
import { indexer } from "envio";
import type {
  Datadisks_Transfer,
  Handbooks_Transfer,
  BaseBadges_TransferSingle,
} from "envio";

// envio v3 loads handlers as ES modules, where a bare JSON import fails.
const kudosBadges: Record<string, number[]> = JSON.parse(
  readFileSync(new URL('./badges.json', import.meta.url), 'utf8')
);
// Polygon badges are no longer minted, so Polygon is not indexed any more.
// This is every PolBadges TransferSingle (to -> ids, in chain order), exported
// once indexed supply matched on-chain totalSupply for every badge id.
const polBadges: Record<string, number[]> = JSON.parse(
  readFileSync(new URL('./polBadges.json', import.meta.url), 'utf8')
);

const datadisksAddresses = [
  '0x5ce61b80931Ea67565f0532965DDe5be2d41331d',
  '0x92B55D5254bC93A4f282224A9C3bD2b7e0eF37fc'
];

const handbooksAddresses = [
  '0x235f3dfe5106f137d8b137c1b7fa115076e8b476',
  '0xdeDEBfC6893D5e7e87Db8A1a88667D2BB746C231',
  '0x58da595fec45ca61cc68883869885e378caf0231',
  '0x0ae1cfd5f84bde987b255e822463a17705ad9ba9',
  '0xa22ed08b4ed3a34ce5c1802748ed8b294f3ec926',
  '0xb9Eef5b84D862e45e6C425574BE23b11CA9211f3',
  '0xe2dd5eb9841920937833c094874ba33d26becb4f',
  '0x8C21eABd632B41f840690C56D9dda70C9FD6E55e',
  '0xd94ecc2f45d7346975f2437c789b3e2e32c397ca'
];

const scorePerType = {
  polBadges: 1,
  baseBadges: 1,
  kudosBadges: 1,
  datadisks: 1,
  handbooks: 3,
};

function getContractIndex(address: string, contractList: string[]): string {
  const index = contractList.findIndex(a => a.toLowerCase() === address.toLowerCase());
  if (index === -1) return '';
  const prefix = contractList === datadisksAddresses ? 'D' : 'H';
  return `${prefix}${(index + 1).toString().padStart(3, '0')}`;
}

async function updateOwnerAssets(
  context: any,
  address: string,
  assetType: 'polBadges' | 'baseBadges' | 'kudosBadges' | 'datadisks' | 'handbooks',
  assetId: string | BigInt,
  isAdd: boolean
) {
  if (!address) {
    return;
  }
  const addressLower = address.toLowerCase();

  const existing = await context.OwnerAssets.get(addressLower);

  // Work on a copy: envio v3 can run a handler more than once per event, and
  // mutating the loaded entity in place carried pushes over (duplicate ids).
  let ownerAssets = existing && {
    ...existing,
    badges: [...existing.badges],
    polBadges: [...existing.polBadges],
    baseBadges: [...existing.baseBadges],
    kudosBadges: [...existing.kudosBadges],
    datadisks: [...existing.datadisks],
    handbooks: [...existing.handbooks],
  };

  if (!ownerAssets) {
    ownerAssets = {
      id: addressLower,
      address: addressLower,
      badges: [],
      polBadges: [],
      baseBadges: [],
      kudosBadges: [],
      datadisks: [],
      handbooks: [],
      score: 0,
      lessonsCompleted: 0,
    };
  }

  const assetArray = ownerAssets[assetType];
  const assetIdString = assetId.toString();

  const isBadge = ['polBadges', 'baseBadges', 'kudosBadges'].includes(assetType);

  if (isAdd) {
    if (isBadge && ownerAssets.badges.includes(BigInt(assetIdString))) {
      // don't update score or lessonsCompleted if the badge is already in the array
      assetArray.push(assetIdString);
    } else {
      assetArray.push(assetIdString);
      ownerAssets.score += scorePerType[assetType];
      if (isBadge) {
        ownerAssets.lessonsCompleted += 1;
        ownerAssets.badges.push(assetIdString);
      }
    }
  } else {
    const assetIndex = assetArray.indexOf(assetIdString);
    if (assetIndex !== -1) {
      assetArray.splice(assetIndex, 1);
      ownerAssets.score -= scorePerType[assetType];
    }
  }

  ownerAssets.badges = ownerAssets.badges.map((id: string | number) => BigInt(id));
  ownerAssets.polBadges = ownerAssets.polBadges.map((id: string | number) => BigInt(id));
  ownerAssets.baseBadges = ownerAssets.baseBadges.map((id: string | number) => BigInt(id));
  ownerAssets.kudosBadges = ownerAssets.kudosBadges.map((id: string | number) => BigInt(id));
  ownerAssets.datadisks = ownerAssets.datadisks.map((id: string) => id);
  ownerAssets.handbooks = ownerAssets.handbooks.map((id: string) => id);

  await context.OwnerAssets.set(ownerAssets);
}

// Import kudos badges on startup
async function importKudosBadges(context: any) {
  console.log('Importing kudos badges...');
  for (const [address, badges] of Object.entries(kudosBadges)) {
    for (const badgeId of badges as number[]) {
      await updateOwnerAssets(context, address, 'kudosBadges', BigInt(badgeId), true);
    }
  }
  console.log('Kudos badges import completed');
}

async function importPolBadges(context: any) {
  console.log('Importing Polygon badges snapshot...');
  for (const [address, badges] of Object.entries(polBadges)) {
    for (const badgeId of badges) {
      await updateOwnerAssets(context, address, 'polBadges', BigInt(badgeId), true);
    }
  }
  console.log('Polygon badges import completed');
}

indexer.onEvent({ contract: "BaseBadges", event: "TransferSingle" }, async ({ event, context }) => {
  const entity: BaseBadges_TransferSingle = {
    id: `${event.chainId}_${event.block.number}_${event.logIndex}`,
    operator: event.params.operator,
    from: event.params.from,
    to: event.params.to,
    event_id: event.params.id,
    value: event.params.value,
  };

  context.BaseBadges_TransferSingle.set(entity);

  // only handle the transfer done by the bankless academy minter account
  if (event.params.from === '0x0000000000000000000000000000000000000000' && event.params.operator?.toLowerCase() === '0x472A74C4F7e281e590Bed861daa66721A6ACADBC'.toLowerCase()) {
    // await updateOwnerAssets(context, event.params.from, 'baseBadges', event.params.id, false);
    await updateOwnerAssets(context, event.params.to, 'baseBadges', event.params.id, true);
  }
});

const handleDatadisksTransfer = async ({ event, context }: { event: any; context: any }) => {
  // console.log('=== DATADISKS TRANSFER EVENT ===');
  // console.log('Event:', {
  //   srcAddress: event.srcAddress,
  //   from: event.params.from,
  //   to: event.params.to,
  //   tokenId: event.params.tokenId,
  //   blockNumber: event.block.number
  // });
  
  // HACK: simulate init event
  if (event.block.number === 107093157) {
    console.log('first datadisk transfer -> import kudos + Polygon badges');
    await importKudosBadges(context);
    await importPolBadges(context);
  }

  const contractIndex = getContractIndex(event.srcAddress, datadisksAddresses);
  const assetType = 'datadisks';

  // console.log('Datadisks transfer analysis:', {
  //   srcAddress: event.srcAddress,
  //   assetType,
  //   contractIndex
  // });

  const entity: Datadisks_Transfer = {
    id: `${event.chainId}_${event.block.number}_${event.logIndex}`,
    from: event.params.from,
    to: event.params.to,
    tokenId: event.params.tokenId.toString(),
    contractIndex: contractIndex,
  };

  await context.Datadisks_Transfer.set(entity);
  // console.log(`Saved ${assetType} transfer entity`);

  if (event.params.from !== '0x0000000000000000000000000000000000000000') {
    await updateOwnerAssets(context, event.params.from, assetType, contractIndex, false);
  }
  await updateOwnerAssets(context, event.params.to, assetType, contractIndex, true);
};

const handleHandbooksTransfer = async ({ event, context }: { event: any; context: any }) => {
  // console.log('=== HANDBOOKS TRANSFER EVENT ===');
  // console.log('Event:', {
  //   srcAddress: event.srcAddress,
  //   from: event.params.from,
  //   to: event.params.to,
  //   tokenId: event.params.tokenId,
  //   blockNumber: event.block.number
  // });

  const contractIndex = getContractIndex(event.srcAddress, handbooksAddresses);
  const assetType = 'handbooks';

  // console.log('=== HANDBOOKS handleTransfer DEBUG ===');
  // console.log('Event details:', {
  //   blockNumber: event.block.number,
  //   srcAddress: event.srcAddress,
  //   from: event.params.from,
  //   to: event.params.to,
  //   tokenId: event.params.tokenId?.toString(),
  //   chainId: event.chainId,
  //   logIndex: event.logIndex
  // });

  // console.log('Transfer analysis:', {
  //   srcAddress: event.srcAddress,
  //   contractList: handbooksAddresses.slice(0, 3) + '...', // Show first 3 addresses
  //   contractIndex,
  //   assetType
  // });

  const entity: Handbooks_Transfer = {
    id: `${event.chainId}_${event.block.number}_${event.logIndex}`,
    from: event.params.from,
    to: event.params.to,
    value: event.params.tokenId.toString(),
    contractIndex: contractIndex,
  };

  // console.log('Entity to save:', entity);
  await context.Handbooks_Transfer.set(entity);
  // console.log(`Saved ${assetType} transfer entity`);

  if (event.params.from !== '0x0000000000000000000000000000000000000000') {
    // console.log(`Updating assets for FROM address: ${event.params.from}, assetType: ${assetType}, contractIndex: ${contractIndex}, isAdd: false`);
    await updateOwnerAssets(context, event.params.from, assetType, contractIndex, false);
  }

  // console.log(`Updating assets for TO address: ${event.params.to}, assetType: ${assetType}, contractIndex: ${contractIndex}, isAdd: true`);
  await updateOwnerAssets(context, event.params.to, assetType, contractIndex, true);

  // console.log('=== HANDBOOKS handleTransfer DEBUG END ===');
};

indexer.onEvent({ contract: "Datadisks", event: "Transfer" }, handleDatadisksTransfer);
indexer.onEvent({ contract: "Handbooks", event: "Transfer" }, handleHandbooksTransfer);
