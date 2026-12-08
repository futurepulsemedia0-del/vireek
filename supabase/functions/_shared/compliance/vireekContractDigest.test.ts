import { describe, expect, it } from "vitest";
import { buildContractDigest, parseClaimedContracts, sortContractReminders, type ClaimedContractReminder } from "./vireekContractDigest.ts";

const r = (o: Partial<ClaimedContractReminder> = {}): ClaimedContractReminder => ({
  log_id: "11111111-1111-4111-8111-111111111111",
  contract_id: "22222222-2222-4222-8222-222222222222",
  kind: "expiring_soon",
  deadline_on: "2027-07-01",
  days_left: 16,
  contract_type: "msa",
  title: "Acme MSA",
  customer_name: "Acme",
  ...o,
});

describe("parseClaimedContracts", () => {
  it("keeps valid rows and drops malformed ones", () => {
    expect(parseClaimedContracts([r(), { log_id: 1 }, null, r({ kind: "bogus" as never }), r({ deadline_on: "tomorrow" })])).toHaveLength(1);
    expect(parseClaimedContracts("nope")).toEqual([]);
  });
});

describe("buildContractDigest", () => {
  it("returns null when nothing was claimed", () => expect(buildContractDigest([])).toBeNull());
  it("lists expired first and counts every kind", () => {
    const d = buildContractDigest([r(), r({ kind: "expired", days_left: -3, deadline_on: "2027-06-12", title: "Old DPA", contract_type: "dpa" })]);
    expect(d?.subject).toBe("Vireek contracts: 2 agreements need attention");
    expect(d?.text.indexOf("Old DPA")).toBeLessThan(d?.text.indexOf("Acme MSA") ?? -1);
    expect(d?.counts.expired).toBe(1);
    expect(d?.text).toContain("3 d ago");
  });
  it("escapes HTML in customer-controlled text", () => {
    const d = buildContractDigest([r({ title: "<script>alert(1)</script>", customer_name: 'A & "B"' })]);
    expect(d?.html).not.toContain("<script>");
    expect(d?.html).toContain("&lt;script&gt;");
    expect(d?.html).toContain("A &amp; &quot;B&quot;");
  });
  it("caps the listed lines and says how many were left out", () => {
    const many = Array.from({ length: 5 }, (_, i) => r({ title: `C${i}` }));
    const d = buildContractDigest(many, 2);
    expect(d?.listed).toBe(2);
    expect(d?.total).toBe(5);
    expect(d?.text).toContain("and 3 more");
  });
  it("sorts without mutating", () => {
    const a = [r(), r({ kind: "expired" })];
    expect(sortContractReminders(a)[0].kind).toBe("expired");
    expect(a[0].kind).toBe("expiring_soon");
  });
});
