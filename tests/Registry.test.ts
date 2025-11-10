// Registry.test.ts
import { describe, it, expect, beforeEach } from "vitest";

const ERR_UNAUTHORIZED = 100;
const ERR_TITLE_NOT_FOUND = 101;
const ERR_PARCEL_EXISTS = 102;
const ERR_INVALID_PARCEL_ID = 103;
const ERR_INVALID_COORDINATES = 104;
const ERR_INVALID_AREA = 105;
const ERR_INVALID_HASH = 106;
const ERR_REGISTRY_LOCKED = 107;
const ERR_INVALID_OWNER = 108;

interface ParcelInfo {
  "title-id": bigint;
  owner: string;
  "registered-at": bigint;
  verified: boolean;
}

class LandTitleNFTMock {
  nextId = 1n;
  titles = new Map<bigint, any>();
  owners = new Map<bigint, string>();

  mintTitle(
    parcelId: string,
    gps: string,
    area: bigint,
    hash: Uint8Array,
    owner: string
  ): { ok: boolean; value: bigint | number } {
    if (this.titles.has(this.nextId)) return { ok: false, value: 109 };
    this.titles.set(this.nextId, { parcelId, gps, area, hash });
    this.owners.set(this.nextId, owner);
    const id = this.nextId;
    this.nextId += 1n;
    return { ok: true, value: id };
  }

  transferTitle(
    titleId: bigint,
    newOwner: string
  ): { ok: boolean; value: boolean | number } {
    if (!this.owners.has(titleId))
      return { ok: false, value: ERR_TITLE_NOT_FOUND };
    this.owners.set(titleId, newOwner);
    return { ok: true, value: true };
  }

  updateMetadata(
    titleId: bigint,
    gps: string,
    area: bigint,
    hash: Uint8Array
  ): { ok: boolean; value: boolean | number } {
    if (!this.titles.has(titleId))
      return { ok: false, value: ERR_TITLE_NOT_FOUND };
    const title = this.titles.get(titleId);
    this.titles.set(titleId, { ...title, gps, area, hash });
    return { ok: true, value: true };
  }
}

class RegistryMock {
  state = {
    active: true,
    admin: "ST1ADMIN",
    parcels: new Map<string, ParcelInfo>(),
    titleToParcel: new Map<bigint, string>(),
  };
  blockHeight = 100n;
  caller = "ST1USER";
  landTitle = new LandTitleNFTMock();

  reset() {
    this.state = {
      active: true,
      admin: "ST1ADMIN",
      parcels: new Map(),
      titleToParcel: new Map(),
    };
    this.blockHeight = 100n;
    this.caller = "ST1USER";
    this.landTitle = new LandTitleNFTMock();
  }

  isRegistryActive(): boolean {
    return this.state.active;
  }

  getParcelInfo(parcelId: string): ParcelInfo | null {
    return this.state.parcels.get(parcelId) ?? null;
  }

  getParcelByTitle(titleId: bigint): string | null {
    return this.state.titleToParcel.get(titleId) ?? null;
  }

  getAdmin(): string {
    return this.state.admin;
  }

  registerParcel(
    parcelId: string,
    gps: string,
    area: bigint,
    hash: Uint8Array,
    owner: string
  ): { ok: boolean; value: bigint | number } {
    if (!this.state.active) return { ok: false, value: ERR_REGISTRY_LOCKED };
    if (this.state.parcels.has(parcelId))
      return { ok: false, value: ERR_PARCEL_EXISTS };
    if (parcelId.length === 0 || parcelId.length > 64)
      return { ok: false, value: ERR_INVALID_PARCEL_ID };
    if (gps.length === 0 || gps.length > 128)
      return { ok: false, value: ERR_INVALID_COORDINATES };
    if (area <= 0n) return { ok: false, value: ERR_INVALID_AREA };
    if (hash.length !== 32) return { ok: false, value: ERR_INVALID_HASH };
    if (owner === this.caller) return { ok: false, value: ERR_INVALID_OWNER };

    const mintResult = this.landTitle.mintTitle(
      parcelId,
      gps,
      area,
      hash,
      owner
    );
    if (!mintResult.ok) return mintResult;

    const titleId = mintResult.value as bigint;
    this.state.parcels.set(parcelId, {
      "title-id": titleId,
      owner,
      "registered-at": this.blockHeight,
      verified: false,
    });
    this.state.titleToParcel.set(titleId, parcelId);
    return { ok: true, value: titleId };
  }

  verifyParcel(parcelId: string): { ok: boolean; value: boolean | number } {
    const parcel = this.state.parcels.get(parcelId);
    if (!parcel) return { ok: false, value: ERR_TITLE_NOT_FOUND };
    if (this.caller !== this.state.admin)
      return { ok: false, value: ERR_UNAUTHORIZED };
    this.state.parcels.set(parcelId, { ...parcel, verified: true });
    return { ok: true, value: true };
  }

  updateParcelOwner(
    parcelId: string,
    newOwner: string
  ): { ok: boolean; value: boolean | number } {
    const parcel = this.state.parcels.get(parcelId);
    if (!parcel) return { ok: false, value: ERR_TITLE_NOT_FOUND };
    if (this.caller !== this.state.admin)
      return { ok: false, value: ERR_UNAUTHORIZED };
    if (newOwner === parcel.owner)
      return { ok: false, value: ERR_INVALID_OWNER };

    const transferResult = this.landTitle.transferTitle(
      parcel["title-id"],
      newOwner
    );
    if (!transferResult.ok) return transferResult;

    this.state.parcels.set(parcelId, { ...parcel, owner: newOwner });
    return { ok: true, value: true };
  }

  pauseRegistry(): { ok: boolean; value: boolean | number } {
    if (this.caller !== this.state.admin)
      return { ok: false, value: ERR_UNAUTHORIZED };
    this.state.active = false;
    return { ok: true, value: true };
  }

  resumeRegistry(): { ok: boolean; value: boolean | number } {
    if (this.caller !== this.state.admin)
      return { ok: false, value: ERR_UNAUTHORIZED };
    this.state.active = true;
    return { ok: true, value: true };
  }

  transferAdmin(newAdmin: string): { ok: boolean; value: boolean | number } {
    if (this.caller !== this.state.admin)
      return { ok: false, value: ERR_UNAUTHORIZED };
    this.state.admin = newAdmin;
    return { ok: true, value: true };
  }

  updateMetadataViaRegistry(
    parcelId: string,
    newGps: string,
    newArea: bigint,
    newHash: Uint8Array
  ): { ok: boolean; value: boolean | number } {
    const parcel = this.state.parcels.get(parcelId);
    if (!parcel) return { ok: false, value: ERR_TITLE_NOT_FOUND };
    if (this.caller !== parcel.owner && this.caller !== this.state.admin)
      return { ok: false, value: ERR_UNAUTHORIZED };
    if (newGps.length === 0 || newGps.length > 128)
      return { ok: false, value: ERR_INVALID_COORDINATES };
    if (newArea <= 0n) return { ok: false, value: ERR_INVALID_AREA };
    if (newHash.length !== 32) return { ok: false, value: ERR_INVALID_HASH };

    return this.landTitle.updateMetadata(
      parcel["title-id"],
      newGps,
      newArea,
      newHash
    );
  }
}

describe("Registry", () => {
  let contract: RegistryMock;

  beforeEach(() => {
    contract = new RegistryMock();
    contract.reset();
  });

  it("registers a new parcel successfully", () => {
    const result = contract.registerParcel(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1n);
    const info = contract.getParcelInfo("PARCEL-001");
    expect(info?.owner).toBe("ST1OWNER");
    expect(info?.verified).toBe(false);
  });

  it("prevents duplicate parcel registration", () => {
    contract.registerParcel(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    const result = contract.registerParcel(
      "PARCEL-001",
      "41.0000,-73.0000",
      6000n,
      new Uint8Array(32).fill(2),
      "ST2OWNER"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_PARCEL_EXISTS);
  });

  it("rejects invalid parcel ID", () => {
    const result = contract.registerParcel(
      "",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_PARCEL_ID);
  });

  it("rejects registration when registry is paused", () => {
    contract.caller = contract.state.admin;
    contract.pauseRegistry();
    contract.caller = "ST1USER";
    const result = contract.registerParcel(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_REGISTRY_LOCKED);
  });

  it("allows admin to verify parcel", () => {
    contract.registerParcel(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    contract.caller = contract.state.admin;
    const result = contract.verifyParcel("PARCEL-001");
    expect(result.ok).toBe(true);
    expect(contract.getParcelInfo("PARCEL-001")?.verified).toBe(true);
  });

  it("prevents non-admin from verifying", () => {
    contract.registerParcel(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    const result = contract.verifyParcel("PARCEL-001");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_UNAUTHORIZED);
  });

  it("links title ID to parcel ID", () => {
    contract.registerParcel(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    const parcelId = contract.getParcelByTitle(1n);
    expect(parcelId).toBe("PARCEL-001");
  });

  it("allows admin to update owner via registry", () => {
    contract.registerParcel(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    contract.caller = contract.state.admin;
    const result = contract.updateParcelOwner("PARCEL-001", "ST2NEW");
    expect(result.ok).toBe(true);
    expect(contract.getParcelInfo("PARCEL-001")?.owner).toBe("ST2NEW");
  });

  it("allows owner to update metadata via registry", () => {
    contract.registerParcel(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    contract.caller = "ST1OWNER";
    const result = contract.updateMetadataViaRegistry(
      "PARCEL-001",
      "41.0000,-73.0000",
      5500n,
      new Uint8Array(32).fill(2)
    );
    expect(result.ok).toBe(true);
  });

  it("allows admin to pause and resume", () => {
    contract.caller = contract.state.admin;
    expect(contract.pauseRegistry().ok).toBe(true);
    expect(contract.isRegistryActive()).toBe(false);
    expect(contract.resumeRegistry().ok).toBe(true);
    expect(contract.isRegistryActive()).toBe(true);
  });

  it("transfers admin role", () => {
    contract.caller = contract.state.admin;
    contract.transferAdmin("ST2NEWADMIN");
    expect(contract.getAdmin()).toBe("ST2NEWADMIN");
  });

  it("rejects registration with same owner as caller", () => {
    const result = contract.registerParcel(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1USER"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_OWNER);
  });

  it("returns null for unknown parcel", () => {
    expect(contract.getParcelInfo("UNKNOWN")).toBeNull();
  });

  it("supports multiple parcels", () => {
    contract.registerParcel(
      "P1",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1"
    );
    contract.registerParcel(
      "P2",
      "41.0000,-73.0000",
      6000n,
      new Uint8Array(32).fill(2),
      "ST2"
    );
    expect(contract.state.parcels.size).toBe(2);
  });

  it("prevents non-owner/non-admin metadata update", () => {
    contract.registerParcel(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    contract.caller = "ST3HACKER";
    const result = contract.updateMetadataViaRegistry(
      "PARCEL-001",
      "99.9999,-99.9999",
      100n,
      new Uint8Array(32).fill(3)
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_UNAUTHORIZED);
  });
});
