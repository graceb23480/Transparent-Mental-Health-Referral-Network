import { describe, expect, it, beforeEach } from "vitest";

// Interfaces for type safety
interface ClarityResponse<T> {
  ok: boolean;
  value: T | number; // number for error codes
}

interface ReferralCriteria {
  issueType: string;
  language: string;
  locationHash: Buffer;
  expertiseTags: string[];
}

interface Referral {
  counselor?: string;
  status: string;
  requestTime: number;
  matchTime?: number;
  expiry: number;
  criteria: ReferralCriteria;
  notes: string;
}

interface CounselorAvailability {
  available: boolean;
  maxActive: number;
  currentActive: number;
  preferredTags: string[];
  languages: string[];
  locationHash: Buffer;
  rating: number;
}

interface ActiveMatch {
  referralId: number;
  status: string;
}

interface ContractState {
  paused: boolean;
  admin: string;
  matchingFee: number;
  totalReferrals: number;
  referrals: Map<string, Referral>;
  counselorAvailability: Map<string, CounselorAvailability>;
  activeMatches: Map<string, ActiveMatch>; // Key as `${user}-${counselor}`
}

// Mock contract implementation
class ReferralMatcherMock {
  private state: ContractState = {
    paused: false,
    admin: "deployer",
    matchingFee: 100,
    totalReferrals: 0,
    referrals: new Map(),
    counselorAvailability: new Map(),
    activeMatches: new Map(),
  };

  private ERR_NOT_AUTHORIZED = 100;
  private ERR_USER_NOT_REGISTERED = 101;
  private ERR_COUNSELOR_NOT_VERIFIED = 102;
  private ERR_NO_MATCH_FOUND = 103;
  private ERR_REFERRAL_ALREADY_EXISTS = 104;
  private ERR_INVALID_CRITERIA = 105;
  private ERR_REFERRAL_NOT_FOUND = 106;
  private ERR_INVALID_STATUS = 107;
  private ERR_PAUSED = 108;

  // Mock helper functions
  private isUserRegistered(_user: string): ClarityResponse<boolean> {
    return { ok: true, value: true }; // Mock registered
  }

  private isCounselorVerified(_counselor: string): ClarityResponse<boolean> {
    return { ok: true, value: true }; // Mock verified
  }

  private findBestMatch(_criteria: ReferralCriteria): ClarityResponse<string | null> {
    return { ok: true, value: "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM" }; // Mock match
  }

  private payIncentive(_counselor: string, _amount: number): ClarityResponse<boolean> {
    return { ok: true, value: true }; // Mock payment
  }

  private incrementActive(counselor: string): ClarityResponse<boolean> {
    const avail = this.state.counselorAvailability.get(counselor);
    if (!avail) return { ok: false, value: this.ERR_COUNSELOR_NOT_VERIFIED };
    this.state.counselorAvailability.set(counselor, { ...avail, currentActive: avail.currentActive + 1 });
    return { ok: true, value: true };
  }

  private decrementActive(counselor: string): ClarityResponse<boolean> {
    const avail = this.state.counselorAvailability.get(counselor);
    if (!avail) return { ok: false, value: this.ERR_COUNSELOR_NOT_VERIFIED };
    if (avail.currentActive === 0) return { ok: true, value: false };
    this.state.counselorAvailability.set(counselor, { ...avail, currentActive: avail.currentActive - 1 });
    return { ok: true, value: true };
  }

  pauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    this.state.paused = true;
    return { ok: true, value: true };
  }

  unpauseContract(caller: string): ClarityResponse<boolean> {
    if (caller !== this.state.admin) {
      return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    }
    this.state.paused = false;
    return { ok: true, value: true };
  }

  submitReferralRequest(
    caller: string,
    issueType: string,
    language: string,
    locationHash: Buffer,
    expertiseTags: string[],
    notes: string
  ): ClarityResponse<boolean> {
    if (this.state.paused) return { ok: false, value: this.ERR_PAUSED };
    if (!this.isUserRegistered(caller).value) return { ok: false, value: this.ERR_USER_NOT_REGISTERED };
    if (this.state.referrals.has(caller)) return { ok: false, value: this.ERR_REFERRAL_ALREADY_EXISTS };
    if (expertiseTags.length > 10) return { ok: false, value: this.ERR_INVALID_CRITERIA };
    const criteria: ReferralCriteria = { issueType, language, locationHash, expertiseTags };
    this.state.referrals.set(caller, {
      status: "pending",
      requestTime: Date.now(),
      expiry: Date.now() + 86400000, // ~10 days
      criteria,
      notes,
    });
    this.state.totalReferrals += 1;
    return { ok: true, value: true };
  }

  matchReferral(caller: string, user: string): ClarityResponse<string> {
    if (this.state.paused) return { ok: false, value: this.ERR_PAUSED };
    if (caller !== this.state.admin && caller !== user) return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    const referral = this.state.referrals.get(user);
    if (!referral) return { ok: false, value: this.ERR_REFERRAL_NOT_FOUND };
    if (referral.status !== "pending") return { ok: false, value: this.ERR_INVALID_STATUS };
    const matchResult = this.findBestMatch(referral.criteria);
    if (!matchResult.value) return { ok: false, value: this.ERR_NO_MATCH_FOUND };
    const counselor = matchResult.value;
    if (!this.isCounselorVerified(counselor).value) return { ok: false, value: this.ERR_COUNSELOR_NOT_VERIFIED };
    const avail = this.state.counselorAvailability.get(counselor);
    if (!avail || !avail.available || avail.currentActive >= avail.maxActive) {
      return { ok: false, value: this.ERR_NO_MATCH_FOUND };
    }
    this.incrementActive(counselor);
    this.state.referrals.set(user, { ...referral, counselor, status: "matched", matchTime: Date.now() });
    const matchKey = `${user}-${counselor}`;
    this.state.activeMatches.set(matchKey, { referralId: this.state.totalReferrals, status: "matched" });
    this.payIncentive(counselor, 50);
    return { ok: true, value: counselor };
  }

  startReferral(caller: string, user: string): ClarityResponse<boolean> {
    if (this.state.paused) return { ok: false, value: this.ERR_PAUSED };
    const referral = this.state.referrals.get(user);
    if (!referral) return { ok: false, value: this.ERR_REFERRAL_NOT_FOUND };
    if (!referral.counselor) return { ok: false, value: this.ERR_INVALID_STATUS };
    if (caller !== referral.counselor) return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    if (referral.status !== "matched") return { ok: false, value: this.ERR_INVALID_STATUS };
    this.state.referrals.set(user, { ...referral, status: "in-progress" });
    const matchKey = `${user}-${referral.counselor}`;
    const match = this.state.activeMatches.get(matchKey)!;
    this.state.activeMatches.set(matchKey, { ...match, status: "in-progress" });
    return { ok: true, value: true };
  }

  completeReferral(caller: string, user: string): ClarityResponse<boolean> {
    if (this.state.paused) return { ok: false, value: this.ERR_PAUSED };
    const referral = this.state.referrals.get(user);
    if (!referral) return { ok: false, value: this.ERR_REFERRAL_NOT_FOUND };
    if (!referral.counselor) return { ok: false, value: this.ERR_INVALID_STATUS };
    if (caller !== user && caller !== referral.counselor) return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    if (referral.status !== "in-progress") return { ok: false, value: this.ERR_INVALID_STATUS };
    this.decrementActive(referral.counselor);
    this.state.referrals.set(user, { ...referral, status: "completed" });
    const matchKey = `${user}-${referral.counselor}`;
    const match = this.state.activeMatches.get(matchKey)!;
    this.state.activeMatches.set(matchKey, { ...match, status: "completed" });
    return { ok: true, value: true };
  }

  disputeReferral(caller: string, user: string, reason: string): ClarityResponse<boolean> {
    if (this.state.paused) return { ok: false, value: this.ERR_PAUSED };
    const referral = this.state.referrals.get(user);
    if (!referral) return { ok: false, value: this.ERR_REFERRAL_NOT_FOUND };
    if (!referral.counselor) return { ok: false, value: this.ERR_INVALID_STATUS };
    if (caller !== user && caller !== referral.counselor) return { ok: false, value: this.ERR_NOT_AUTHORIZED };
    if (referral.status !== "in-progress") return { ok: false, value: this.ERR_INVALID_STATUS };
    this.state.referrals.set(user, { ...referral, status: "disputed" });
    const matchKey = `${user}-${referral.counselor}`;
    const match = this.state.activeMatches.get(matchKey)!;
    this.state.activeMatches.set(matchKey, { ...match, status: "disputed" });
    return { ok: true, value: true };
  }

  updateCounselorAvailability(
    caller: string,
    available: boolean,
    maxActive: number,
    preferredTags: string[],
    languages: string[],
    locationHash: Buffer,
    rating: number
  ): ClarityResponse<boolean> {
    if (this.state.paused) return { ok: false, value: this.ERR_PAUSED };
    if (!this.isCounselorVerified(caller).value) return { ok: false, value: this.ERR_COUNSELOR_NOT_VERIFIED };
    if (preferredTags.length > 10 || maxActive > 10) return { ok: false, value: this.ERR_INVALID_CRITERIA };
    this.state.counselorAvailability.set(caller, {
      available,
      maxActive,
      currentActive: this.state.counselorAvailability.get(caller)?.currentActive ?? 0,
      preferredTags,
      languages,
      locationHash,
      rating,
    });
    return { ok: true, value: true };
  }

  getReferralDetails(user: string): ClarityResponse<Referral | null> {
    return { ok: true, value: this.state.referrals.get(user) ?? null };
  }

  getCounselorAvailability(counselor: string): ClarityResponse<CounselorAvailability | null> {
    return { ok: true, value: this.state.counselorAvailability.get(counselor) ?? null };
  }

  getActiveMatch(user: string, counselor: string): ClarityResponse<ActiveMatch | null> {
    return { ok: true, value: this.state.activeMatches.get(`${user}-${counselor}`) ?? null };
  }

  isContractPaused(): ClarityResponse<boolean> {
    return { ok: true, value: this.state.paused };
  }

  getTotalReferrals(): ClarityResponse<number> {
    return { ok: true, value: this.state.totalReferrals };
  }
}

// Test setup
const accounts = {
  deployer: "deployer",
  user: "user1",
  counselor: "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM",
};

describe("ReferralMatcher Contract", () => {
  let contract: ReferralMatcherMock;

  beforeEach(() => {
    contract = new ReferralMatcherMock();
  });

  it("should allow admin to pause and unpause contract", () => {
    const pauseResult = contract.pauseContract(accounts.deployer);
    expect(pauseResult).toEqual({ ok: true, value: true });
    expect(contract.isContractPaused()).toEqual({ ok: true, value: true });

    const unpauseResult = contract.unpauseContract(accounts.deployer);
    expect(unpauseResult).toEqual({ ok: true, value: true });
    expect(contract.isContractPaused()).toEqual({ ok: true, value: false });
  });

  it("should prevent non-admin from pausing", () => {
    const pauseResult = contract.pauseContract(accounts.user);
    expect(pauseResult).toEqual({ ok: false, value: 100 });
  });

  it("should submit referral request successfully", () => {
    const result = contract.submitReferralRequest(
      accounts.user,
      "anxiety",
      "en",
      Buffer.from("hash"),
      ["trauma", "cbt"],
      "notes"
    );
    expect(result).toEqual({ ok: true, value: true });
    const details = contract.getReferralDetails(accounts.user);
    expect(details.value?.status).toBe("pending");
    expect(details.value?.criteria).toEqual({
      issueType: "anxiety",
      language: "en",
      locationHash: Buffer.from("hash"),
      expertiseTags: ["trauma", "cbt"],
    });
    expect(contract.getTotalReferrals()).toEqual({ ok: true, value: 1 });
  });

  it("should prevent duplicate referral requests", () => {
    contract.submitReferralRequest(accounts.user, "anxiety", "en", Buffer.from("hash"), ["trauma"], "notes");
    const duplicateResult = contract.submitReferralRequest(
      accounts.user,
      "depression",
      "en",
      Buffer.from("hash"),
      ["cbt"],
      "more notes"
    );
    expect(duplicateResult).toEqual({ ok: false, value: 104 });
  });

  it("should prevent invalid criteria in referral request", () => {
    const result = contract.submitReferralRequest(
      accounts.user,
      "anxiety",
      "en",
      Buffer.from("hash"),
      Array(11).fill("tag"),
      "notes"
    );
    expect(result).toEqual({ ok: false, value: 105 });
  });

  it("should match referral successfully", () => {
    contract.submitReferralRequest(accounts.user, "anxiety", "en", Buffer.from("hash"), ["trauma"], "notes");
    contract.updateCounselorAvailability(
      accounts.counselor,
      true,
      5,
      ["trauma"],
      ["en"],
      Buffer.from("hash"),
      90
    );
    const matchResult = contract.matchReferral(accounts.user, accounts.user);
    expect(matchResult).toEqual({ ok: true, value: accounts.counselor });
    const details = contract.getReferralDetails(accounts.user);
    expect(details.value?.status).toBe("matched");
    expect(details.value?.counselor).toBe(accounts.counselor);
    const match = contract.getActiveMatch(accounts.user, accounts.counselor);
    expect(match.value?.status).toBe("matched");
    expect(match.value?.referralId).toBe(1);
  });

  it("should prevent matching when paused", () => {
    contract.pauseContract(accounts.deployer);
    const matchResult = contract.matchReferral(accounts.user, accounts.user);
    expect(matchResult).toEqual({ ok: false, value: 108 });
  });

  it("should prevent non-authorized match attempts", () => {
    contract.submitReferralRequest(accounts.user, "anxiety", "en", Buffer.from("hash"), ["trauma"], "notes");
    const matchResult = contract.matchReferral("unauthorized", accounts.user);
    expect(matchResult).toEqual({ ok: false, value: 100 });
  });

  it("should start referral successfully", () => {
    contract.submitReferralRequest(accounts.user, "anxiety", "en", Buffer.from("hash"), ["trauma"], "notes");
    contract.updateCounselorAvailability(
      accounts.counselor,
      true,
      5,
      ["trauma"],
      ["en"],
      Buffer.from("hash"),
      90
    );
    contract.matchReferral(accounts.user, accounts.user);
    const startResult = contract.startReferral(accounts.counselor, accounts.user);
    expect(startResult).toEqual({ ok: true, value: true });
    const details = contract.getReferralDetails(accounts.user);
    expect(details.value?.status).toBe("in-progress");
    const match = contract.getActiveMatch(accounts.user, accounts.counselor);
    expect(match.value?.status).toBe("in-progress");
  });

  it("should complete referral successfully", () => {
    contract.submitReferralRequest(accounts.user, "anxiety", "en", Buffer.from("hash"), ["trauma"], "notes");
    contract.updateCounselorAvailability(
      accounts.counselor,
      true,
      5,
      ["trauma"],
      ["en"],
      Buffer.from("hash"),
      90
    );
    contract.matchReferral(accounts.user, accounts.user);
    contract.startReferral(accounts.counselor, accounts.user);
    const completeResult = contract.completeReferral(accounts.user, accounts.user);
    expect(completeResult).toEqual({ ok: true, value: true });
    const details = contract.getReferralDetails(accounts.user);
    expect(details.value?.status).toBe("completed");
    const match = contract.getActiveMatch(accounts.user, accounts.counselor);
    expect(match.value?.status).toBe("completed");
  });

  it("should dispute referral successfully", () => {
    contract.submitReferralRequest(accounts.user, "anxiety", "en", Buffer.from("hash"), ["trauma"], "notes");
    contract.updateCounselorAvailability(
      accounts.counselor,
      true,
      5,
      ["trauma"],
      ["en"],
      Buffer.from("hash"),
      90
    );
    contract.matchReferral(accounts.user, accounts.user);
    contract.startReferral(accounts.counselor, accounts.user);
    const disputeResult = contract.disputeReferral(accounts.user, accounts.user, "poor service");
    expect(disputeResult).toEqual({ ok: true, value: true });
    const details = contract.getReferralDetails(accounts.user);
    expect(details.value?.status).toBe("disputed");
    const match = contract.getActiveMatch(accounts.user, accounts.counselor);
    expect(match.value?.status).toBe("disputed");
  });

  it("should update counselor availability successfully", () => {
    const updateResult = contract.updateCounselorAvailability(
      accounts.counselor,
      true,
      5,
      ["trauma", "cbt"],
      ["en", "es"],
      Buffer.from("hash"),
      90
    );
    expect(updateResult).toEqual({ ok: true, value: true });
    const avail = contract.getCounselorAvailability(accounts.counselor);
    expect(avail.value).toEqual({
      available: true,
      maxActive: 5,
      currentActive: 0,
      preferredTags: ["trauma", "cbt"],
      languages: ["en", "es"],
      locationHash: Buffer.from("hash"),
      rating: 90,
    });
  });

  it("should prevent invalid counselor availability updates", () => {
    const updateResult = contract.updateCounselorAvailability(
      accounts.counselor,
      true,
      11, // Exceeds max
      ["trauma"],
      ["en"],
      Buffer.from("hash"),
      90
    );
    expect(updateResult).toEqual({ ok: false, value: 105 });
  });
});