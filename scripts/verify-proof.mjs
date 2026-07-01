import assert from "node:assert/strict";
import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(process.argv[2] ?? ".");
const repo = process.env.GITHUB_REPOSITORY ?? "clynbmilio/spam-risk-reviewer-runx";
const proofRawBase = `https://raw.githubusercontent.com/${repo}/proof`;
const mainRawBase = `https://raw.githubusercontent.com/${repo}/main`;
const repoUrl = `https://github.com/${repo}`;

async function readText(relativePath) {
  return readFile(path.join(root, relativePath), "utf8");
}

function parseJsonLoose(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  assert.ok(start >= 0 && end >= start, "output must include a JSON object");
  return JSON.parse(text.slice(start, end + 1));
}

async function readJson(relativePath) {
  return parseJsonLoose(await readText(relativePath));
}

async function readJsonOptional(relativePath) {
  try {
    return await readJson(relativePath);
  } catch (error) {
    if (error?.code === "ENOENT") {
      return null;
    }
    throw error;
  }
}

async function writeJson(relativePath, value) {
  await writeFile(path.join(root, relativePath), `${JSON.stringify(value, null, 2)}\n`, "utf8");
}

function rawProof(relativePath) {
  return `${proofRawBase}/${relativePath}`;
}

function rawMain(relativePath) {
  return `${mainRawBase}/${relativePath}`;
}

function firstText(...values) {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
  }
  return "";
}

const allowPacket = await readJson("artifacts/direct-allow-output.json");
const blockPacket = await readJson("artifacts/direct-block-output.json");
const revisePacket = await readJson("artifacts/direct-revise-output.json");
const doctor = await readJson("artifacts/doctor-output.json");
const publish = await readJsonOptional("artifacts/runx-publish-output.json");
const harness = await readJson("artifacts/harness-output.json");
const dogfood = await readJson("artifacts/dogfood-run-output.json");
const verify = await readJson("artifacts/dogfood-receipt-verify-output.json");
const prEvidence = (await readJsonOptional("artifacts/pr-evidence.json")) ?? {};

assert.equal(allowPacket.review?.verdict, "allow", "allow fixture must return allow");
assert.equal(blockPacket.review?.verdict, "block", "block fixture must return block");
assert.equal(revisePacket.review?.verdict, "revise", "revise fixture must return revise");
assert.equal(doctor.status, "success", "runx doctor must pass");
assert.equal(harness.status, "passed", "runx harness must pass");
assert.equal(dogfood.status, "sealed", "dogfood run must be sealed");
assert.equal(verify.valid, true, "dogfood receipt must verify");

const publicUrl = firstText(
  process.argv[3],
  publish?.registry?.publish?.public_url,
  publish?.publish?.public_url,
  publish?.public_url,
  publish?.url,
);
const publishedVersion = firstText(
  process.argv[4],
  publish?.registry?.publish?.version,
  publish?.publish?.version,
  publish?.version,
);
assert.match(publicUrl, /^https?:\/\//, "registry publish must return public_url");

const receiptId = String(dogfood.receipt_id ?? "");
assert.match(receiptId, /\S+/, "dogfood output must include receipt_id");

const receiptSource = path.join(root, "receipts", `${receiptId}.json`);
const portableReceiptName = `${receiptId.replaceAll(":", "_")}.json`;
const portableReceiptPath = `published-receipts/${portableReceiptName}`;
await mkdir(path.join(root, "published-receipts"), { recursive: true });
await copyFile(receiptSource, path.join(root, portableReceiptPath));

const artifactUrls = {
  public_url: publicUrl,
  source_url: firstText(prEvidence.source_url, `${repoUrl}/tree/main`),
  source_repo: firstText(prEvidence.source_repo, repoUrl),
  pr_url: firstText(prEvidence.pr_url),
  x_yaml: firstText(prEvidence.x_yaml, rawMain("X.yaml")),
  skill_md: firstText(prEvidence.skill_md, rawMain("SKILL.md")),
  tool: rawMain("tools/spam/risk_review/run.mjs"),
  schema: rawMain("schemas/spam-risk-review.schema.json"),
  direct_allow_output: rawProof("artifacts/direct-allow-output.json"),
  direct_block_output: rawProof("artifacts/direct-block-output.json"),
  direct_revise_output: rawProof("artifacts/direct-revise-output.json"),
  doctor_output: rawProof("artifacts/doctor-output.json"),
  harness_output: rawProof("artifacts/harness-output.json"),
  dogfood_run_output: rawProof("artifacts/dogfood-run-output.json"),
  receipt_verify: rawProof("artifacts/dogfood-receipt-verify-output.json"),
  receipt_public_key: rawMain("artifacts/receipt-public-key.json"),
  receipt: rawProof(portableReceiptPath),
  evidence_json: rawProof("artifacts/evidence.json"),
  report: rawProof("artifacts/report.md"),
  verification_json: rawProof("artifacts/verification-summary.json"),
};

const verification = {
  schema: "spam-risk-reviewer.verification.v1",
  checked_at: new Date().toISOString(),
  status: "verified",
  public_url: publicUrl,
  published_version: publishedVersion,
  direct_cases: {
    allow_verdict: allowPacket.review.verdict,
    block_verdict: blockPacket.review.verdict,
    revise_verdict: revisePacket.review.verdict,
  },
  doctor: {
    status: doctor.status,
    errors: doctor.summary?.errors ?? 0,
    warnings: doctor.summary?.warnings ?? 0,
  },
  harness: {
    status: harness.status,
    case_count: harness.case_count,
    assertion_error_count: harness.assertion_error_count,
    receipt_ids: harness.receipt_ids,
  },
  dogfood: {
    status: dogfood.status,
    receipt_id: receiptId,
    receipt_path: portableReceiptPath,
    verify_valid: verify.valid,
  },
  checks: {
    doctor_success: doctor.status === "success",
    harness_passed: harness.status === "passed",
    dogfood_sealed: dogfood.status === "sealed",
    receipt_verify_valid: verify.valid === true,
    block_case_blocks: blockPacket.review.verdict === "block",
    allow_case_allows: allowPacket.review.verdict === "allow",
    revise_case_revises: revisePacket.review.verdict === "revise",
  },
  artifact_urls: artifactUrls,
};

const evidence = {
  schema: "frantic.delivery.evidence.v1",
  bounty: "p-a7db78d8a8",
  bounty_number: 62,
  title: "runx skill: spam risk reviewer",
  summary: "Deterministic runx spam-risk reviewer skill with allow, revise, and block coverage plus a sealed dogfood receipt that passes runx verify.",
  public_url: publicUrl,
  source_repo: repoUrl,
  pr_url: artifactUrls.pr_url,
  artifact_urls: artifactUrls,
  dogfood: {
    case: "scraped-cold-outreach-block",
    run_status: dogfood.status,
    verdict: blockPacket.review.verdict,
    risk_score: blockPacket.review.risk_score,
    receipt_ref: `runx:receipt:${receiptId}`,
    receipt_url: artifactUrls.receipt,
    receipt_verify_url: artifactUrls.receipt_verify,
    verify_valid: verify.valid,
    verify_command: `runx verify --receipt ${portableReceiptPath} --json`,
  },
  observations: [
    {
      title: "Three deterministic review lanes",
      evidence: "Harness and direct fixtures cover allow, revise, and block outcomes with consent, source, controls, sender identity, and volume fields.",
      artifact: artifactUrls.harness_output,
    },
    {
      title: "High-risk spam pattern is blocked",
      evidence: "The dogfood case uses a scraped public directory source, no consent, missing unsubscribe, unsafe volume, and deceptive copy; verdict is block.",
      artifact: artifactUrls.direct_block_output,
    },
    {
      title: "Receipt verifies",
      evidence: "The dogfood run produced a sealed runx receipt and runx verify returned valid=true.",
      artifact: artifactUrls.receipt_verify,
    },
    {
      title: "Public source files are raw fetchable",
      evidence: "X.yaml, SKILL.md, schema, tool source, evidence, report, verification JSON, and receipt are all exposed as direct raw URLs.",
      artifact: artifactUrls.x_yaml,
    },
  ],
  acceptance_mapping: [
    {
      criterion: "public runx registry listing",
      evidence: [publicUrl],
    },
    {
      criterion: "raw X.yaml and SKILL.md",
      evidence: [artifactUrls.x_yaml, artifactUrls.skill_md],
    },
    {
      criterion: "public PR against runxhq/runx",
      evidence: [artifactUrls.pr_url],
    },
    {
      criterion: "real dogfood run with receipt",
      evidence: [artifactUrls.dogfood_run_output, artifactUrls.receipt, `runx:receipt:${receiptId}`],
    },
    {
      criterion: "receipt passes runx verify",
      evidence: [artifactUrls.receipt_verify, "valid=true"],
    },
    {
      criterion: "verification_json and evidence_json include dogfood details",
      evidence: [artifactUrls.verification_json, artifactUrls.evidence_json],
    },
  ],
};

const report = `# Frantic #62 Spam Risk Reviewer Delivery

Bounty: p-a7db78d8a8
Title: runx skill: spam risk reviewer

## Summary

This delivery adds a governed runx skill named \`spam-risk-reviewer\`. It reviews outbound messaging plans before send and emits \`runx.spam_risk_review.result.v1\` with verdict, risk score, evidence signals, policy checks, required fixes, and receipt-bound provenance.

## Public Links

- runx listing: ${publicUrl}
- source: ${artifactUrls.source_url}
- PR: ${artifactUrls.pr_url || "not recorded"}
- X.yaml: ${artifactUrls.x_yaml}
- SKILL.md: ${artifactUrls.skill_md}
- evidence JSON: ${artifactUrls.evidence_json}
- verification JSON: ${artifactUrls.verification_json}
- dogfood receipt: ${artifactUrls.receipt}
- receipt verification: ${artifactUrls.receipt_verify}

## Verification

- doctor status: ${doctor.status}
- harness status: ${harness.status}
- harness case count: ${harness.case_count}
- dogfood status: ${dogfood.status}
- dogfood receipt: runx:receipt:${receiptId}
- receipt verify valid: ${verify.valid}

## Dogfood Case

The dogfood run uses \`fixtures/high-risk-cold-outreach.json\`, a deliberately unsafe cold outreach fixture with scraped recipients, no consent, no unsubscribe link, weak sender identity, high volume, and deceptive pressure copy. The skill returns verdict \`block\` with risk score ${blockPacket.review.risk_score}.
`;

await writeJson("artifacts/verification-summary.json", verification);
await writeJson("artifacts/evidence.json", evidence);
await writeJson("artifacts/receipt-file-map.json", {
  receipt_id: receiptId,
  portable_path: portableReceiptPath,
});
await writeFile(path.join(root, "artifacts", "report.md"), report, "utf8");
process.stdout.write(`${JSON.stringify(verification, null, 2)}\n`);
