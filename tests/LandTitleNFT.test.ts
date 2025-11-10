import { describe, it, expect, beforeEach } from "vitest";
import { Cl } from "@stacks/transactions";

const ERR_UNAUTHORIZED = 100;
const ERR_TITLE_EXISTS = 101;
const ERR_TITLE_NOT_FOUND = 102;
const ERR_INVALID_PARCEL_ID = 103;
const ERR_INVALID_COORDINATES = 104;
const ERR_INVALID_AREA = 105;
const ERR_INVALID_HASH = 106;
const ERR_INVALID_STATUS = 107;
const ERR_NOT_OWNER = 109;
const ERR_STATUS_LOCKED = 110;
const ERR_INVALID_NEW_OWNER = 111;

interface TitleMetadata {
  "parcel-id": string;
  "gps-coordinates": string;
  "area-sqft": bigint;
  "legal-description-hash": Uint8Array;
  "current-owner": string;
  "registration-timestamp": bigint;
  status: string;
  "transfer-history": bigint[];
}

class LandTitleNFTMock {
  state: {
    nextTitleId: bigint;
    titles: Map<bigint, TitleMetadata>;
    parcelIndex: Map<string, bigint>;
    nftOwners: Map<bigint, string>;
  } = {
    nextTitleId: 1n,
    titles: new Map(),
    parcelIndex: new Map(),
    nftOwners: new Map(),
  };

  blockHeight = 100n;
  caller = "ST1TEST";
  admin = "ST1ADMIN";

  reset() {
    this.state = {
      nextTitleId: 1n,
      titles: new Map(),
      parcelIndex: new Map(),
      nftOwners: new Map(),
    };
    this.blockHeight = 100n;
    this.caller = "ST1TEST";
  }

  getTitle(titleId: bigint): TitleMetadata | null {
    return this.state.titles.get(titleId) ?? null;
  }

  getTitleIdByParcel(parcelId: string): bigint | null {
    return this.state.parcelIndex.get(parcelId) ?? null;
  }

  getOwner(titleId: bigint): string | null {
    return this.state.nftOwners.get(titleId) ?? null;
  }

  mintTitle(
    parcelId: string,
    gps: string,
    area: bigint,
    hash: Uint8Array,
    initialOwner: string
  ): { ok: boolean; value: bigint | number } {
    if (parcelId.length === 0 || parcelId.length > 64)
      return { ok: false, value: ERR_INVALID_PARCEL_ID };
    if (gps.length === 0 || gps.length > 128)
      return { ok: false, value: ERR_INVALID_COORDINATES };
    if (area <= 0n) return { ok: false, value: ERR_INVALID_AREA };
    if (hash.length !== 32) return { ok: false, value: ERR_INVALID_HASH };
    if (this.state.parcelIndex.has(parcelId))
      return { ok: false, value: ERR_TITLE_EXISTS };

    const titleId = this.state.nextTitleId;
    this.state.nftOwners.set(titleId, initialOwner);
    this.state.titles.set(titleId, {
      "parcel-id": parcelId,
      "gps-coordinates": gps,
      "area-sqft": area,
      "legal-description-hash": hash,
      "current-owner": initialOwner,
      "registration-timestamp": this.blockHeight,
      status: "active",
      "transfer-history": [],
    });
    this.state.parcelIndex.set(parcelId, titleId);
    this.state.nextTitleId += 1n;
    return { ok: true, value: titleId };
  }

  transferTitle(
    titleId: bigint,
    newOwner: string
  ): { ok: boolean; value: boolean | number } {
    const metadata = this.state.titles.get(titleId);
    if (!metadata) return { ok: false, value: ERR_TITLE_NOT_FOUND };
    if (this.state.nftOwners.get(titleId) !== this.caller)
      return { ok: false, value: ERR_NOT_OWNER };
    if (metadata.status === "disputed" || metadata.status === "inactive")
      return { ok: false, value: ERR_STATUS_LOCKED };
    if (newOwner === this.caller)
      return { ok: false, value: ERR_INVALID_NEW_OWNER };

    this.state.nftOwners.set(titleId, newOwner);
    const history = [...metadata["transfer-history"], this.blockHeight].slice(
      -20
    );
    this.state.titles.set(titleId, {
      ...metadata,
      "current-owner": newOwner,
      status: "transferred",
      "transfer-history": history,
    });
    return { ok: true, value: true };
  }

  updateTitleStatus(
    titleId: bigint,
    newStatus: string
  ): { ok: boolean; value: boolean | number } {
    const metadata = this.state.titles.get(titleId);
    if (!metadata) return { ok: false, value: ERR_TITLE_NOT_FOUND };
    const validStatuses = [
      "active",
      "disputed",
      "mortgaged",
      "transferred",
      "inactive",
    ];
    if (!validStatuses.includes(newStatus))
      return { ok: false, value: ERR_INVALID_STATUS };
    if (
      metadata["current-owner"] !== this.caller &&
      this.caller !== this.admin
    ) {
      return { ok: false, value: ERR_UNAUTHORIZED };
    }
    this.state.titles.set(titleId, { ...metadata, status: newStatus });
    return { ok: true, value: true };
  }

  burnTitle(titleId: bigint): { ok: boolean; value: boolean | number } {
    const metadata = this.state.titles.get(titleId);
    if (!metadata) return { ok: false, value: ERR_TITLE_NOT_FOUND };
    if (this.state.nftOwners.get(titleId) !== this.caller)
      return { ok: false, value: ERR_NOT_OWNER };
    if (metadata.status !== "inactive")
      return { ok: false, value: ERR_STATUS_LOCKED };

    this.state.titles.delete(titleId);
    this.state.nftOwners.delete(titleId);
    this.state.parcelIndex.delete(metadata["parcel-id"]);
    return { ok: true, value: true };
  }

  updateMetadata(
    titleId: bigint,
    newGps: string,
    newArea: bigint,
    newHash: Uint8Array
  ): { ok: boolean; value: boolean | number } {
    const metadata = this.state.titles.get(titleId);
    if (!metadata) return { ok: false, value: ERR_TITLE_NOT_FOUND };
    if (this.state.nftOwners.get(titleId) !== this.caller)
      return { ok: false, value: ERR_NOT_OWNER };
    if (newGps.length === 0 || newGps.length > 128)
      return { ok: false, value: ERR_INVALID_COORDINATES };
    if (newArea <= 0n) return { ok: false, value: ERR_INVALID_AREA };
    if (newHash.length !== 32) return { ok: false, value: ERR_INVALID_HASH };

    this.state.titles.set(titleId, {
      ...metadata,
      "gps-coordinates": newGps,
      "area-sqft": newArea,
      "legal-description-hash": newHash,
    });
    return { ok: true, value: true };
  }
}

describe("LandTitleNFT", () => {
  let contract: LandTitleNFTMock;

  beforeEach(() => {
    contract = new LandTitleNFTMock();
    contract.reset();
  });

  it("mints a new land title successfully", () => {
    const result = contract.mintTitle(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1n);
    const metadata = contract.getTitle(1n);
    expect(metadata?.["parcel-id"]).toBe("PARCEL-001");
    expect(metadata?.status).toBe("active");
    expect(contract.getOwner(1n)).toBe("ST1OWNER");
  });

  it("prevents duplicate parcel registration", () => {
    contract.mintTitle(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    const result = contract.mintTitle(
      "PARCEL-001",
      "40.7128,-74.0060",
      6000n,
      new Uint8Array(32).fill(2),
      "ST2OWNER"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_TITLE_EXISTS);
  });

  it("rejects invalid parcel ID", () => {
    const result = contract.mintTitle(
      "",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_PARCEL_ID);
  });

  it("rejects invalid GPS coordinates", () => {
    const longCoords = "x".repeat(129);
    const result = contract.mintTitle(
      "PARCEL-001",
      longCoords,
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_COORDINATES);
  });

  it("rejects zero or negative area", () => {
    const result = contract.mintTitle(
      "PARCEL-001",
      "40.7128,-74.0060",
      0n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_AREA);
  });

  it("transfers title ownership successfully", () => {
    contract.caller = "ST1OWNER";
    contract.mintTitle(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    const result = contract.transferTitle(1n, "ST2BUYER");
    expect(result.ok).toBe(true);
    expect(contract.getOwner(1n)).toBe("ST2BUYER");
    const metadata = contract.getTitle(1n);
    expect(metadata?.status).toBe("transferred");
    expect(metadata?.["transfer-history"]).toContain(contract.blockHeight);
  });

  it("blocks transfer when status is disputed", () => {
    contract.caller = "ST1OWNER";
    contract.mintTitle(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    contract.updateTitleStatus(1n, "disputed");
    const result = contract.transferTitle(1n, "ST2BUYER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_STATUS_LOCKED);
  });

  it("allows admin to update status", () => {
    contract.caller = "ST1OWNER";
    contract.mintTitle(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    contract.caller = contract.admin;
    const result = contract.updateTitleStatus(1n, "mortgaged");
    expect(result.ok).toBe(true);
    expect(contract.getTitle(1n)?.status).toBe("mortgaged");
  });

  it("prevents non-owner from updating status", () => {
    contract.caller = "ST1OWNER";
    contract.mintTitle(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    contract.caller = "ST3HACKER";
    const result = contract.updateTitleStatus(1n, "inactive");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_UNAUTHORIZED);
  });

  it("burns inactive title successfully", () => {
    contract.caller = "ST1OWNER";
    contract.mintTitle(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    contract.updateTitleStatus(1n, "inactive");
    const result = contract.burnTitle(1n);
    expect(result.ok).toBe(true);
    expect(contract.getTitle(1n)).toBeNull();
    expect(contract.getTitleIdByParcel("PARCEL-001")).toBeNull();
  });

  it("rejects burn if not inactive", () => {
    contract.caller = "ST1OWNER";
    contract.mintTitle(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    const result = contract.burnTitle(1n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_STATUS_LOCKED);
  });

  it("updates metadata fields correctly", () => {
    contract.caller = "ST1OWNER";
    contract.mintTitle(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    const result = contract.updateMetadata(
      1n,
      "41.0000,-73.0000",
      5500n,
      new Uint8Array(32).fill(2)
    );
    expect(result.ok).toBe(true);
    const metadata = contract.getTitle(1n);
    expect(metadata?.["gps-coordinates"]).toBe("41.0000,-73.0000");
    expect(metadata?.["area-sqft"]).toBe(5500n);
  });

  it("limits transfer history to 20 entries", () => {
    contract.caller = "ST1OWNER";
    contract.mintTitle(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    for (let i = 0; i < 25; i++) {
      contract.transferTitle(1n, `ST${i + 2}`);
      contract.caller = `ST${i + 2}`;
      contract.blockHeight += 1n;
    }
    const history = contract.getTitle(1n)?.["transfer-history"];
    expect(history?.length).toBe(20);
  });

  it("retrieves title by parcel ID", () => {
    contract.mintTitle(
      "PARCEL-001",
      "40.7128,-74.0060",
      5000n,
      new Uint8Array(32).fill(1),
      "ST1OWNER"
    );
    const titleId = contract.getTitleIdByParcel("PARCEL-001");
    expect(titleId).toBe(1n);
  });

  it("returns null for non-existent title", () => {
    const title = contract.getTitle(999n);
    expect(title).toBeNull();
  });
});
