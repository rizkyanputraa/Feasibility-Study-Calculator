import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateFeasibility,
  calculateSensitivityResult,
  computeEscalatedSeries,
  computeIrr,
  computeItemDepreciation,
  computePaybackPeriod,
  validateProjectState,
} from './feasibilityEngine';
import { createSampleProjectState } from './sampleData';
import type { OperatingLineItem, ProjectState } from '../types/feasibility';

test('computeEscalatedSeries handles fixed, custom, none, and avoids double escalation', () => {
  const baseItem: OperatingLineItem = {
    id: 'r1',
    name: 'Test',
    yearlyValues: [100, 100, 100],
    hasManualPerYearEdits: false,
    applyEscalationToManual: false,
    escalationMode: 'fixed',
    fixedEscalationRate: 10,
    customEscalationRates: [0, 10, 20],
  };

  assert.deepEqual(
    computeEscalatedSeries(baseItem, 3).map((n) => Number(n.toFixed(4))),
    [100, 110, 121],
  );

  assert.deepEqual(
    computeEscalatedSeries({ ...baseItem, escalationMode: 'custom' }, 3).map((n) =>
      Number(n.toFixed(4)),
    ),
    [100, 110, 132],
  );

  assert.deepEqual(
    computeEscalatedSeries({ ...baseItem, escalationMode: 'none' }, 3),
    [100, 100, 100],
  );

  // Manual edits with applyEscalationToManual = false must NOT double-escalate
  const manualNoDouble: OperatingLineItem = {
    ...baseItem,
    yearlyValues: [100, 130, 160],
    hasManualPerYearEdits: true,
    applyEscalationToManual: false,
  };
  assert.deepEqual(computeEscalatedSeries(manualNoDouble, 3), [100, 130, 160]);

  // Manual edits with applyEscalationToManual = true applies escalation factor
  const manualWithEsc: OperatingLineItem = {
    ...manualNoDouble,
    applyEscalationToManual: true,
  };
  assert.deepEqual(
    computeEscalatedSeries(manualWithEsc, 3).map((n) => Number(n.toFixed(4))),
    [100, 143, 193.6],
  );
});

test('computeItemDepreciation computes straight-line upfront and staged depreciation accurately', () => {
  const upfront = computeItemDepreciation(
    {
      id: 'i1',
      name: 'Mesin',
      timingMode: 'upfront',
      upfrontAmount: 500,
      stagedAmounts: [500, 0, 0, 0],
      isDepreciable: true,
      usefulLife: 3,
      salvageValue: 50,
    },
    3,
  );
  assert.deepEqual(upfront.investmentOutflowByYear, [500, 0, 0, 0]);
  assert.deepEqual(upfront.depreciationByYear, [0, 150, 150, 150]);
  assert.equal(upfront.totalSalvageAtEnd, 50);

  const staged = computeItemDepreciation(
    {
      id: 'i2',
      name: 'Bangunan',
      timingMode: 'staged',
      upfrontAmount: 0,
      stagedAmounts: [200, 100, 0, 0],
      isDepreciable: true,
      usefulLife: 2,
      salvageValue: 0,
    },
    3,
  );
  assert.deepEqual(staged.investmentOutflowByYear, [200, 100, 0, 0]);
  // Year 0 tranche (200) depreciates Year 1 & 2 (100/yr). Year 1 tranche (100) depreciates Year 2 & 3 (50/yr).
  assert.deepEqual(staged.depreciationByYear, [0, 100, 150, 50]);
});

test('computeIrr handles standard cash flows, all-positive, and all-negative edge cases', () => {
  // CF = [-1000, 500, 500, 500] -> IRR ~ 23.375%
  const irr1 = computeIrr([-1000, 500, 500, 500], 10);
  assert.equal(irr1.status, 'found');
  assert.ok(irr1.value !== null && Math.abs(irr1.value - 23.375) < 0.05);

  const allPos = computeIrr([100, 200, 300], 10);
  assert.equal(allPos.value, null);
  assert.equal(allPos.status, 'no_sign_change');

  const allNeg = computeIrr([-100, -200, -300], 10);
  assert.equal(allNeg.value, null);
  assert.equal(allNeg.status, 'no_sign_change');
});

test('computePaybackPeriod interpolates years and months accurately', () => {
  // Year 0: -100, Year 1: -60, Year 2: +20 => crosses 0 in Year 2 at 60/80 = 0.75 => 1 tahun 9 bulan
  const pb = computePaybackPeriod([-100, -60, 20, 100], 3);
  assert.equal(pb.achieved, true);
  assert.equal(pb.years, 1);
  assert.equal(pb.months, 9);
  assert.equal(pb.formatted, '1 tahun 9 bulan');

  const never = computePaybackPeriod([-100, -80, -50], 2);
  assert.equal(never.achieved, false);
});

test('calculateFeasibility evaluates tax, loss carry-forward, terminal inflows, NPV, and PI', () => {
  const base: ProjectState = {
    general: {
      projectName: 'Uji Pajak & Modal Kerja',
      duration: 2,
      baseYear: 2026,
      discountRate: 10,
      taxRate: 20,
      enableLossCarryForward: true,
      initialWorkingCapital: 100,
      returnWorkingCapital: true,
    },
    revenues: [
      {
        id: 'r1',
        name: 'Sales',
        yearlyValues: [100, 300],
        hasManualPerYearEdits: true,
        applyEscalationToManual: false,
        escalationMode: 'none',
        fixedEscalationRate: 0,
        customEscalationRates: [0, 0],
      },
    ],
    investments: [
      {
        id: 'i1',
        name: 'Asset',
        timingMode: 'upfront',
        upfrontAmount: 200,
        stagedAmounts: [200, 0, 0],
        isDepreciable: true,
        usefulLife: 2,
        salvageValue: 20,
      },
    ],
    opex: [
      {
        id: 'o1',
        name: 'Opex',
        yearlyValues: [60, 60],
        hasManualPerYearEdits: true,
        applyEscalationToManual: false,
        escalationMode: 'none',
        fixedEscalationRate: 0,
        customEscalationRates: [0, 0],
      },
    ],
  };

  // Dep = (200 - 20) / 2 = 90/yr
  // Year 0: inv = 200 + 100 = 300 -> CF0 = -300
  // Year 1: Rev=100, Opex=60, EBITDA=40, Dep=90, EBT=-50 -> Tax=0, carriedLoss=50 -> CF1 = 100-60-0 = 40
  // Year 2: Rev=300, Opex=60, EBITDA=240, Dep=90, EBT=150 -> Taxable = 150-50 = 100 -> Tax=20
  //         Terminal = 20 (salvage) + 100 (WC return) = 120 -> CF2 = 300-60-20+120 = 340
  const withCarry = calculateFeasibility(base);
  assert.equal(withCarry.cashFlows[0].netCashFlow, -300);
  assert.equal(withCarry.cashFlows[1].tax, 0);
  assert.equal(withCarry.cashFlows[1].netCashFlow, 40);
  assert.equal(withCarry.cashFlows[2].taxableIncome, 100);
  assert.equal(withCarry.cashFlows[2].tax, 20);
  assert.equal(withCarry.cashFlows[2].netCashFlow, 340);

  // Check NPV = -300 + 40/1.1 + 340/1.21
  const expectedNpv = -300 + 40 / 1.1 + 340 / 1.21;
  assert.ok(Math.abs(withCarry.npv - expectedNpv) < 1e-6);

  // PI = (40/1.1 + 340/1.21) / 300
  const expectedPi = (40 / 1.1 + 340 / 1.21) / 300;
  assert.ok(withCarry.pi !== null && Math.abs(withCarry.pi - expectedPi) < 1e-6);

  // Without loss carry forward: Year 2 taxable = 150 -> tax = 30
  const noCarry = calculateFeasibility({
    ...base,
    general: { ...base.general, enableLossCarryForward: false },
  });
  assert.equal(noCarry.cashFlows[2].taxableIncome, 150);
  assert.equal(noCarry.cashFlows[2].tax, 30);
});

test('1-year duration project & sample data compute cleanly without NaN', () => {
  const sample = createSampleProjectState();
  const sampleRes = calculateFeasibility(sample);
  assert.equal(sampleRes.cashFlows.length, 6);
  assert.equal(sampleRes.overallFeasible, true);
  assert.ok(sampleRes.npv > 0);
  assert.ok(sampleRes.irr.value !== null && sampleRes.irr.value > sample.general.discountRate);
  assert.ok(sampleRes.pi !== null && sampleRes.pi > 1);

  const sensDown = calculateSensitivityResult(sample, -30, 30);
  assert.ok(sensDown.npv < sampleRes.npv);

  // 1-year edge case
  const oneYear: ProjectState = {
    ...sample,
    general: { ...sample.general, duration: 1 },
  };
  const oneYearRes = calculateFeasibility(oneYear);
  assert.equal(oneYearRes.cashFlows.length, 2);
  assert.ok(Number.isFinite(oneYearRes.npv));

  const validation = validateProjectState(sample);
  assert.equal(validation.hasErrors, false);
});

import { calculateScenarioComparison } from './feasibilityEngine';
import { duplicateSavedProject, normalizeProjectState } from './projectStorage';

test('calculateScenarioComparison orders Pesimis, Moderat, Optimis NPVs correctly', () => {
  const sample = createSampleProjectState();
  const scenarios = calculateScenarioComparison(sample);
  assert.equal(scenarios.length, 3);
  const [pess, mod, opt] = scenarios;
  assert.equal(pess.config.key, 'pessimistic');
  assert.equal(mod.config.key, 'moderate');
  assert.equal(opt.config.key, 'optimistic');
  assert.ok(pess.result.npv < mod.result.npv);
  assert.ok(mod.result.npv < opt.result.npv);
});

test('normalizeProjectState and duplicateSavedProject preserve backward compatibility', () => {
  const sample = createSampleProjectState();
  const withoutNotes: ProjectState = {
    general: sample.general,
    revenues: sample.revenues,
    investments: sample.investments,
    opex: sample.opex,
  };
  const normalized = normalizeProjectState(withoutNotes);
  assert.ok(normalized.notes);
  assert.equal(normalized.notes.businessAssumptions, '');
  assert.deepEqual(normalized.notes.risks, []);

  const dup = duplicateSavedProject({
    id: 'orig-1',
    updatedAt: '2026-01-01T00:00:00.000Z',
    state: sample,
  });
  assert.notEqual(dup.id, 'orig-1');
  assert.ok(dup.state.general.projectName.includes('(Salinan)'));
  assert.equal(dup.state.notes?.risks.length, sample.notes?.risks.length);
});

import { buildPdfDocument } from './exportUtils';
import { resizeNumberArray } from './feasibilityEngine';

test('buildPdfDocument generates multi-page PDF with charts and non-wrapping cash flow chunks', () => {
  const sample = createSampleProjectState();
  const res = calculateFeasibility(sample);
  const doc = buildPdfDocument(sample, res);
  const bytes = new Uint8Array(doc.output('arraybuffer'));
  const header = new TextDecoder().decode(bytes.slice(0, 5));
  assert.equal(header, '%PDF-');
  assert.ok(bytes.byteLength > 4000);
  // Page 1: Summary & Scenarios, Page 2: Charts, Page 3: Itemized Breakdown, Page 4+: Cash Flow Table
  assert.ok(doc.getNumberOfPages() >= 4);
  const allPdfContent = (doc.internal.pages ?? []).flat().join('\n');
  assert.ok(allPdfContent.includes('Investasi: Mesin Roasting'));
  assert.ok(allPdfContent.includes('Investasi: Modal Kerja Awal'));
  assert.ok(allPdfContent.includes('Thn 0:'));
  assert.ok(allPdfContent.includes('Thn 1:'));

  // 12-year project chunks year columns into multiple tables so numbers never wrap downward
  const longProject: ProjectState = {
    ...sample,
    general: { ...sample.general, duration: 12 },
    revenues: sample.revenues.map((r) => ({
      ...r,
      yearlyValues: resizeNumberArray(r.yearlyValues, 12, r.yearlyValues[0] ?? 0),
      customEscalationRates: resizeNumberArray(r.customEscalationRates, 12, r.fixedEscalationRate),
    })),
    opex: sample.opex.map((o) => ({
      ...o,
      yearlyValues: resizeNumberArray(o.yearlyValues, 12, o.yearlyValues[0] ?? 0),
      customEscalationRates: resizeNumberArray(o.customEscalationRates, 12, o.fixedEscalationRate),
    })),
  };
  const longRes = calculateFeasibility(longProject);
  const longDoc = buildPdfDocument(longProject, longRes);
  assert.ok(longDoc.getNumberOfPages() >= 5);
});

test('revenue sharing calculates percentage of total gross revenue, reduces tax & NPV, and validates bounds', () => {
  const sample = createSampleProjectState();
  const baseRes = calculateFeasibility(sample);
  assert.equal(baseRes.totalRevenueSharingNominal, 0);
  assert.equal(baseRes.cashFlows[1].revenueSharing, 0);

  const withRevShare: ProjectState = {
    ...sample,
    general: {
      ...sample.general,
      enableRevenueSharing: true,
      revenueSharingRate: 10,
    },
  };
  const rsRes = calculateFeasibility(withRevShare);

  // Year 0 has 0 revenue -> 0 revenue sharing
  assert.equal(rsRes.cashFlows[0].revenueSharing, 0);
  // Year 1 total gross revenue = 1,330,000,000 -> 10% = 133,000,000
  assert.equal(rsRes.cashFlows[1].revenueSharing, rsRes.cashFlows[1].totalRevenue * 0.1);
  assert.equal(
    rsRes.cashFlows[1].totalOpex,
    baseRes.cashFlows[1].totalOpex + rsRes.cashFlows[1].revenueSharing,
  );
  assert.ok(Math.abs(rsRes.totalRevenueSharingNominal - rsRes.totalRevenueNominal * 0.1) < 1e-4);
  // Tax is lower because revenue sharing reduces taxable income
  assert.ok(rsRes.cashFlows[1].tax < baseRes.cashFlows[1].tax);
  assert.ok(rsRes.npv < baseRes.npv);

  // Sensitivity scales revenue sharing proportionally with gross revenue
  const sensUp = calculateSensitivityResult(withRevShare, 20, 0);
  const resUp = calculateFeasibility(withRevShare, { revenueMultiplier: 1.2 });
  assert.equal(sensUp.npv, resUp.npv);
  assert.ok(Math.abs(resUp.cashFlows[1].revenueSharing - rsRes.cashFlows[1].revenueSharing * 1.2) < 1e-4);

  // Validation rejects out-of-range percentage
  const invalidNeg = validateProjectState({
    ...withRevShare,
    general: { ...withRevShare.general, revenueSharingRate: -5 },
  });
  assert.equal(invalidNeg.hasErrors, true);
  assert.ok(invalidNeg.general.revenueSharingRate);

  const invalidOver = validateProjectState({
    ...withRevShare,
    general: { ...withRevShare.general, revenueSharingRate: 120 },
  });
  assert.equal(invalidOver.hasErrors, true);
  assert.ok(invalidOver.general.revenueSharingRate);

  // PDF builds cleanly with revenue sharing enabled
  const rsDoc = buildPdfDocument(withRevShare, rsRes);
  assert.ok(rsDoc.getNumberOfPages() >= 4);
});

import { mapExtractedPayloadToProjectState } from './aiDocumentMapper';

test('mapExtractedPayloadToProjectState sanitizes bounds, staged CapEx, and avoids double escalation', () => {
  const mapped = mapExtractedPayloadToProjectState(
    {
      summary: 'Berhasil membaca RAB Kafe.',
      warnings: ['Tarif pajak diasumsikan 22%.', ''],
      general: {
        projectName: 'Kafe Nusantara',
        duration: 4,
        baseYear: 2027,
        discountRate: 14,
        taxRate: 22,
        initialWorkingCapital: -50_000_000,
        returnWorkingCapital: true,
        enableRevenueSharing: true,
        revenueSharingRate: 150, // out of bounds -> clamped to 100
      },
      revenues: [
        {
          name: 'Penjualan Kopi',
          yearlyValues: [500_000_000, 600_000_000, 720_000_000, 800_000_000],
          escalationMode: 'fixed',
          fixedEscalationRate: 10,
        },
        {
          name: 'Katering',
          yearlyValues: [100_000_000],
          escalationMode: 'fixed',
          fixedEscalationRate: 5,
        },
      ],
      investments: [
        {
          name: 'Renovasi Bertahap',
          stagedAmounts: [200_000_000, 100_000_000],
          isDepreciable: true,
          usefulLife: 4,
        },
      ],
      opex: [
        {
          name: 'Bahan Baku',
          yearlyValues: [200_000_000],
          escalationMode: 'fixed',
          fixedEscalationRate: 4,
        },
      ],
      notes: {
        businessAssumptions: 'Buka 7 hari seminggu',
        targetMarket: 'Pekerja kantor',
        risks: [{ risk: 'Harga sewa naik', level: 'High', mitigation: 'Kontrak 4 tahun' }],
      },
    },
    'rab_kafe.xlsx',
  );

  assert.equal(mapped.projectState.general.projectName, 'Kafe Nusantara');
  assert.equal(mapped.projectState.general.duration, 4);
  assert.equal(mapped.projectState.general.initialWorkingCapital, 0);
  assert.equal(mapped.projectState.general.revenueSharingRate, 100);
  assert.equal(mapped.warnings.length, 1);

  // Explicit multi-year revenue keeps values without compounding escalation again
  assert.equal(mapped.projectState.revenues[0].hasManualPerYearEdits, true);
  assert.equal(mapped.projectState.revenues[0].applyEscalationToManual, false);
  assert.equal(mapped.projectState.revenues[0].yearlyValues.length, 4);

  // Single-year revenue with fixed escalation preserves fixed mode
  assert.equal(mapped.projectState.revenues[1].hasManualPerYearEdits, false);
  assert.equal(mapped.projectState.revenues[1].escalationMode, 'fixed');
  assert.equal(mapped.projectState.revenues[1].yearlyValues.length, 4);

  // Staged investment resized to duration + 1 (Years 0..4)
  assert.equal(mapped.projectState.investments[0].timingMode, 'staged');
  assert.equal(mapped.projectState.investments[0].stagedAmounts.length, 5);
  assert.equal(mapped.projectState.investments[0].stagedAmounts[1], 100_000_000);

  // Risk level normalized from 'High' -> 'Tinggi'
  assert.equal(mapped.projectState.notes?.risks[0].level, 'Tinggi');

  // Mapped ProjectState passes feasibility engine & validation cleanly
  const validation = validateProjectState(mapped.projectState);
  assert.equal(validation.hasErrors, false);
  const res = calculateFeasibility(mapped.projectState);
  assert.equal(res.cashFlows.length, 5);
});

