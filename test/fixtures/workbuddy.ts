export const TEST_NOW = new Date("2026-12-31T04:00:00.000Z");

export function createSummaryData(
  overrides: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    IsPaidUser: true,
    TotalCredits: 2860,
    Packages: [
      {
        PackageCode: "TCACA_code_050_6t7VYZvW4S",
        PackageName: "标准版月包",
        CycleTotalCapacity: 4000,
        CycleRemainCapacity: 2580,
        PackageEndTime: "2027-01-15 00:00:00",
      },
      {
        PackageCode: "TCACA_code_052_HmVLg9MxG1",
        PackageName: "加量包",
        CycleTotalCapacity: 500,
        CycleRemainCapacity: 280,
        PackageEndTime: "2027-02-01 00:00:00",
      },
    ],
    ...overrides,
  };
}

export function createFreeAccounts(): Array<Record<string, unknown>> {
  return [
    {
      PackageCode: "TCACA_code_050_6t7VYZvW4S",
      CycleCapacitySizePrecise: "4000",
      CycleCapacityRemainPrecise: "1280",
      CycleEndTime: "2027-01-15 00:00:00",
      Status: 0,
      AccountAttributes: [{ Key: "grantReason", Value: "标准版月包" }],
    },
    {
      PackageCode: "TCACA_code_000_signin",
      CycleCapacitySize: 100,
      CycleCapacityRemainPrecise: "50",
      CycleEndTime: "2027-01-02 10:00:00",
      Status: 0,
      AccountAttributes: [
        { Key: "grantReason", Value: "每日签到" },
        { Key: "other", Value: "ignored" },
      ],
    },
    {
      PackageCode: "TCACA_code_used_up",
      CycleCapacitySizePrecise: "100",
      CycleCapacityRemainPrecise: "0",
      CycleEndTime: "2027-01-20 00:00:00",
      Status: 3,
    },
    {
      PackageCode: "TCACA_code_expired",
      CycleCapacitySizePrecise: "100",
      CycleCapacityRemainPrecise: "10",
      CycleEndTime: "2026-12-30 00:00:00",
      Status: 0,
    },
  ];
}

export function createPaidAccounts(): Array<Record<string, unknown>> {
  return [
    {
      PackageCode: "TCACA_code_052_HmVLg9MxG1",
      CycleCapacitySizePrecise: "500",
      CycleCapacityRemainPrecise: "280",
      CycleEndTime: "2027-02-01 00:00:00",
      Status: 0,
      AccountAttributes: [{ Key: "grantReason", Value: "加量包" }],
    },
  ];
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}
