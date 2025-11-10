// Transfer.test.ts
import { describe, it, expect, beforeEach } from "vitest";

const ERR_UNAUTHORIZED = 100;
const ERR_TITLE_NOT_FOUND = 101;
const ERR_INVALID_STATUS = 102;
const ERR_TRANSFER_LOCKED = 103;
const ERR_INVALID_BUYER = 104;
const ERR_FEE_TRANSFER_FAILED = 105;
const ERR_INVALID_FEE = 107;
const ERR_NOT_OWNER = 108;

interface ActiveTransfer {
  "title-id": bigint;
  buyer: string;
  price: bigint;
  "initiated-at": bigint;
  status: string;
}

interface TransferRecord {
  from: string;
  to: string;
  price: bigint;
  timestamp: bigint;
}

class LandTitleNFTMock {
  owners = new Map<bigint, string>();
  statuses = new Map<bigint, string>();

  getOwner(titleId: bigint): string | null {
    return this.owners.get(titleId) ?? null;
  }

  getStatus(titleId: bigint): string | null {
    return this.statuses.get(titleId) ?? null;
  }

  transferTitle(
    titleId: bigint,
    newOwner: string
  ): { ok: boolean; value: boolean | number } {
    if (!this.owners.has(titleId))
      return { ok: false, value: ERR_TITLE_NOT_FOUND };
    this.owners.set(titleId, newOwner);
    this.statuses.set(titleId, "transferred");
    return { ok: true, value: true };
  }

  setOwner(titleId: bigint, owner: string) {
    this.owners.set(titleId, owner);
    this.statuses.set(titleId, "active");
  }
}

class AdminMock {
  admin = "ST1ADMIN";
  getAdmin(): string {
    return this.admin;
  }
}

class TransferMock {
  state = {
    fee: 5000000n,
    recipient: "ST1FEE",
    enabled: true,
    active: new Map<bigint, ActiveTransfer>(),
    history: new Map<bigint, TransferRecord[]>(),
  };
  blockHeight = 100n;
  caller = "ST1USER";
  stxTransfers: { amount: bigint; from: string; to: string }[] = [];
  landTitle = new LandTitleNFTMock();
  admin = new AdminMock();

  reset() {
    this.state = {
      fee: 5000000n,
      recipient: "ST1FEE",
      enabled: true,
      active: new Map(),
      history: new Map(),
    };
    this.blockHeight = 100n;
    this.caller = "ST1USER";
    this.stxTransfers = [];
    this.landTitle = new LandTitleNFTMock();
    this.landTitle.setOwner(1n, "ST1OWNER");
  }

  getTransferFee(): bigint {
    return this.state.fee;
  }

  getFeeRecipient(): string {
    return this.state.recipient;
  }

  getActiveTransfer(titleId: bigint): ActiveTransfer | null {
    return this.state.active.get(titleId) ?? null;
  }

  getTransferHistory(titleId: bigint): TransferRecord[] | null {
    return this.state.history.get(titleId) ?? null;
  }

  isTransferEnabled(): boolean {
    return this.state.enabled;
  }

  initiateTransfer(
    titleId: bigint,
    buyer: string,
    price: bigint
  ): { ok: boolean; value: boolean | number } {
    if (!this.state.enabled) return { ok: false, value: ERR_TRANSFER_LOCKED };
    const owner = this.landTitle.getOwner(titleId);
    if (!owner || owner !== this.caller)
      return { ok: false, value: ERR_NOT_OWNER };
    const status = this.landTitle.getStatus(titleId);
    if (status !== "active") return { ok: false, value: ERR_INVALID_STATUS };
    if (this.state.active.has(titleId))
      return { ok: false, value: ERR_TRANSFER_LOCKED };
    if (buyer === this.caller) return { ok: false, value: ERR_INVALID_BUYER };
    if (price < 0n) return { ok: false, value: ERR_INVALID_FEE };

    this.state.active.set(titleId, {
      "title-id": titleId,
      buyer,
      price,
      "initiated-at": this.blockHeight,
      status: "pending",
    });
    return { ok: true, value: true };
  }

  acceptTransfer(titleId: bigint): { ok: boolean; value: boolean | number } {
    const transfer = this.state.active.get(titleId);
    if (!transfer) return { ok: false, value: ERR_TITLE_NOT_FOUND };
    if (this.caller !== transfer.buyer)
      return { ok: false, value: ERR_UNAUTHORIZED };
    if (transfer.status !== "pending")
      return { ok: false, value: ERR_INVALID_STATUS };

    this.stxTransfers.push({
      amount: this.state.fee,
      from: this.caller,
      to: this.state.recipient,
    });
    const transferResult = this.landTitle.transferTitle(
      titleId,
      transfer.buyer
    );
    if (!transferResult.ok) return transferResult;

    const history = this.state.history.get(titleId) || [];
    const newRecord: TransferRecord = {
      from: this.landTitle.getOwner(titleId)!,
      to: transfer.buyer,
      price: transfer.price,
      timestamp: this.blockHeight,
    };
    const updated = history.length >= 50 ? history.slice(1) : history;
    this.state.history.set(titleId, [...updated, newRecord]);

    this.state.active.delete(titleId);
    return { ok: true, value: true };
  }

  cancelTransfer(titleId: bigint): { ok: boolean; value: boolean | number } {
    const transfer = this.state.active.get(titleId);
    if (!transfer) return { ok: false, value: ERR_TITLE_NOT_FOUND };
    const owner = this.landTitle.getOwner(titleId);
    if (this.caller !== owner && this.caller !== transfer.buyer)
      return { ok: false, value: ERR_UNAUTHORIZED };
    this.state.active.delete(titleId);
    return { ok: true, value: true };
  }

  setTransferFee(newFee: bigint): { ok: boolean; value: boolean | number } {
    if (this.caller !== this.admin.getAdmin())
      return { ok: false, value: ERR_UNAUTHORIZED };
    this.state.fee = newFee;
    return { ok: true, value: true };
  }

  setFeeRecipient(newRecipient: string): {
    ok: boolean;
    value: boolean | number;
  } {
    if (this.caller !== this.admin.getAdmin())
      return { ok: false, value: ERR_UNAUTHORIZED };
    this.state.recipient = newRecipient;
    return { ok: true, value: true };
  }

  toggleTransferEnabled(): { ok: boolean; value: boolean | number } {
    if (this.caller !== this.admin.getAdmin())
      return { ok: false, value: ERR_UNAUTHORIZED };
    this.state.enabled = !this.state.enabled;
    return { ok: true, value: this.state.enabled };
  }

  forceCancelTransfer(titleId: bigint): {
    ok: boolean;
    value: boolean | number;
  } {
    if (this.caller !== this.admin.getAdmin())
      return { ok: false, value: ERR_UNAUTHORIZED };
    this.state.active.delete(titleId);
    return { ok: true, value: true };
  }
}

describe("Transfer", () => {
  let contract: TransferMock;

  beforeEach(() => {
    contract = new TransferMock();
    contract.reset();
  });

  it("initiates transfer successfully", () => {
    contract.caller = "ST1OWNER";
    const result = contract.initiateTransfer(1n, "ST2BUYER", 100000000n);
    expect(result.ok).toBe(true);
    const transfer = contract.getActiveTransfer(1n);
    expect(transfer?.buyer).toBe("ST2BUYER");
    expect(transfer?.price).toBe(100000000n);
  });

  it("accepts transfer and pays fee", () => {
    contract.caller = "ST1OWNER";
    contract.initiateTransfer(1n, "ST2BUYER", 100000000n);
    contract.caller = "ST2BUYER";
    const result = contract.acceptTransfer(1n);
    expect(result.ok).toBe(true);
    expect(contract.stxTransfers).toContainEqual({
      amount: 5000000n,
      from: "ST2BUYER",
      to: "ST1FEE",
    });
    expect(contract.landTitle.getOwner(1n)).toBe("ST2BUYER");
    expect(contract.getActiveTransfer(1n)).toBeNull();
  });

  it("records transfer in history", () => {
    contract.caller = "ST1OWNER";
    contract.initiateTransfer(1n, "ST2BUYER", 100000000n);
    contract.caller = "ST2BUYER";
    contract.acceptTransfer(1n);
    const history = contract.getTransferHistory(1n);
    expect(history?.length).toBe(1);
    expect(history?.[0].to).toBe("ST2BUYER");
  });

  it("caps history at 50 entries", () => {
    contract.caller = "ST1OWNER";
    for (let i = 0; i < 55; i++) {
      contract.initiateTransfer(1n, `ST${i + 2}`, 1000000n + BigInt(i));
      contract.caller = `ST${i + 2}`;
      contract.acceptTransfer(1n);
      contract.caller = "ST1OWNER";
      contract.landTitle.setOwner(1n, "ST1OWNER");
      contract.blockHeight += 1n;
    }
    const history = contract.getTransferHistory(1n);
    expect(history?.length).toBe(50);
  });

  it("cancels transfer by owner or buyer", () => {
    contract.caller = "ST1OWNER";
    contract.initiateTransfer(1n, "ST2BUYER", 100000000n);
    contract.caller = "ST2BUYER";
    const result = contract.cancelTransfer(1n);
    expect(result.ok).toBe(true);
    expect(contract.getActiveTransfer(1n)).toBeNull();
  });

  it("admin can set transfer fee", () => {
    contract.caller = "ST1ADMIN";
    contract.setTransferFee(10000000n);
    expect(contract.getTransferFee()).toBe(10000000n);
  });

  it("admin can toggle transfer enabled", () => {
    contract.caller = "ST1ADMIN";
    contract.toggleTransferEnabled();
    expect(contract.isTransferEnabled()).toBe(false);
  });

  it("prevents transfer when disabled", () => {
    contract.caller = "ST1ADMIN";
    contract.toggleTransferEnabled();
    contract.caller = "ST1OWNER";
    const result = contract.initiateTransfer(1n, "ST2BUYER", 100000000n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_TRANSFER_LOCKED);
  });

  it("rejects initiate if not owner", () => {
    contract.caller = "ST3HACKER";
    const result = contract.initiateTransfer(1n, "ST2BUYER", 100000000n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_OWNER);
  });

  it("rejects accept if not buyer", () => {
    contract.caller = "ST1OWNER";
    contract.initiateTransfer(1n, "ST2BUYER", 100000000n);
    contract.caller = "ST3HACKER";
    const result = contract.acceptTransfer(1n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_UNAUTHORIZED);
  });

  it("prevents self-transfer", () => {
    contract.caller = "ST1OWNER";
    const result = contract.initiateTransfer(1n, "ST1OWNER", 100000000n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_BUYER);
  });

  it("admin can force cancel", () => {
    contract.caller = "ST1OWNER";
    contract.initiateTransfer(1n, "ST2BUYER", 100000000n);
    contract.caller = "ST1ADMIN";
    contract.forceCancelTransfer(1n);
    expect(contract.getActiveTransfer(1n)).toBeNull();
  });

  it("blocks initiate if status not active", () => {
    contract.landTitle.statuses.set(1n, "disputed");
    contract.caller = "ST1OWNER";
    const result = contract.initiateTransfer(1n, "ST2BUYER", 100000000n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_STATUS);
  });

  it("returns null for non-existent transfer", () => {
    expect(contract.getActiveTransfer(999n)).toBeNull();
  });
});
