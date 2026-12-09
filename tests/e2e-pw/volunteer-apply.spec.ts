// SPDX-License-Identifier: Hippocratic-3.0
//
// Volunteer sign-up, end to end, in a real browser against the REAL backend
// (jawafdehi-api `volunteers` app) started by the API repo's integration.yml.
//
// That stack runs with a FAKE mail sender: every code and notification is written
// to an outbox the test reads at /api/volunteers/test/outbox/ (an endpoint that
// exists only while a fake sender is on, which the API refuses at start-up in
// production). The workflow also generates a throwaway HR key pair: the platform
// gets the public half; this spec gets the private half
// (VOLUNTEER_HR_TEST_PRIVATE_KEY, a PEM path) to prove the browser uploaded only
// ciphertext that the private key can open.
//
// Without that stack (e.g. `bun run e2e` against a plain dev backend) the whole
// file skips rather than failing.
import { readFileSync } from "node:fs";
import { createPrivateKey, privateDecrypt, constants, createDecipheriv } from "node:crypto";
import { test, expect, type Page, type APIRequestContext } from "@playwright/test";

const PDF = Buffer.concat([Buffer.from("%PDF-1.4\n% citizenship scan, Sita Sharma\n"), Buffer.alloc(4000, 0x30)]);
const KEY_PATH = process.env.VOLUNTEER_HR_TEST_PRIVATE_KEY ?? "";

const unique = () => `sita.${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}@example.org`;

async function outbox(request: APIRequestContext, to: string) {
  const res = await request.get(`/api/volunteers/test/outbox/?to=${encodeURIComponent(to)}`);
  expect(res.ok(), "the E2E backend must run with VOLUNTEER_MAIL_BACKEND=fake").toBeTruthy();
  return (await res.json()) as { subject: string; body: string; to: string }[];
}

async function latestCode(request: APIRequestContext, to: string) {
  await expect.poll(async () => (await outbox(request, to)).length).toBeGreaterThan(0);
  const mails = await outbox(request, to);
  return mails[mails.length - 1].subject.split(" ")[0];
}

// The first visit to /volunteer/apply compiles it on the vite dev server
// (~30 s cold in CI), so these flows get more than the default 30 s.
test.describe.configure({ timeout: 120_000 });

// Fetch the admin document endpoint from the page, as `user` (or signed out).
// In the browser, not via `request`: the dev-login session cookie is Secure, and
// only a browser sends that back to http://127.0.0.1 (Playwright's API context
// does not), which is also how an admin would actually reach it.
async function fetchAsUser(page: Page, user: string | null, docId: string) {
  await page.context().clearCookies();
  if (user) {
    const ok = await page.evaluate(
      async (u) =>
        (
          await fetch("/api/casework/auth/dev-login/", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ username: u, password: u }),
          })
        ).ok,
      user,
    );
    expect(ok, `dev-login as ${user} (DEV_AUTH + seed_dev)`).toBe(true);
  }
  return page.evaluate(async (id) => {
    const r = await fetch(`/api/volunteers/admin/documents/${id}/`);
    return { status: r.status, body: r.ok ? await r.json() : null };
  }, docId);
}

test.beforeEach(async ({ page, request }) => {
  const probe = await request.get("/api/volunteers/test/outbox/?to=probe@example.org");
  test.skip(!probe.ok(), "needs the integration stack's fake mail sender (jawafdehi-api integration.yml)");
  await page.addInitScript(() => {
    localStorage.setItem("jawafdehi_analytics_consent", "denied");
    localStorage.setItem("i18nextLng", "en");
  });
});

async function openAndRequestCode(page: Page, email: string) {
  await page.goto("/volunteer/?apply=1");
  const dialog = page.getByRole("dialog");
  await dialog.locator("#verify-email").fill(email);
  await dialog.getByRole("button", { name: "Email me a code" }).click();
  await expect(dialog.getByText(email)).toBeVisible();
  return dialog;
}

// The six boxes take a paste into the first one (OtpInput's onPaste), which
// replaces whatever is there; typing into them depends on focus hops.
async function typeCode(page: Page, code: string) {
  const first = page.getByRole("dialog").locator("#code");
  await expect(first).toBeEnabled();
  await first.evaluate((el, value) => {
    const data = new DataTransfer();
    data.setData("text", value);
    el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  }, code);
}

/** Date fields open in B.S. (a picker, not an <input>); switch one to A.D. and type the date. */
async function fillDateAD(page: Page, id: string, isoDate: string) {
  await page.locator(`#${id}-toggle`).getByRole("radio", { name: "A.D." }).click();
  await page.locator(`#${id}`).fill(isoDate);
}

test("full sign-up: email code, encrypted ID upload, sign, submit, mails", async ({ page, request }) => {
  test.skip(!KEY_PATH, "VOLUNTEER_HR_TEST_PRIVATE_KEY not set");
  const email = unique();
  await openAndRequestCode(page, email);

  // Wrong code first: rejected, stays in the dialog.
  const code = await latestCode(request, email);
  await typeCode(page, code === "000000" ? "111111" : "000000");
  await expect(page.getByText("That code doesn't match")).toBeVisible();

  await typeCode(page, code);
  await expect(page).toHaveURL(/\/volunteer\/apply\/?$/);

  // Step 1: about you. The verified email is pre-filled and read-only.
  await expect(page.locator("#email")).toHaveValue(email);
  await expect(page.locator("#email")).toHaveAttribute("readonly", "");
  await page.locator("#fullName").fill("Sita Sharma");
  await fillDateAD(page, "dob", "1998-04-12");
  await page.getByRole("radio", { name: "Female" }).click();
  await page.locator("#phone").fill("9841234567");
  await page.locator("#currentAddress").fill("Pulchowk, Lalitpur");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 2: identity + the ID file, encrypted in the browser before upload.
  await page.locator("#idNumber").fill("27-01-75-01234");
  await fillDateAD(page, "idIssueDate", "2016-05-01");
  await page.locator("#idDistrict").fill("Lalitpur");
  const upload = page.waitForResponse((r) => r.url().includes("/api/volunteers/documents/"));
  const request_ = page.waitForRequest((r) => r.url().includes("/api/volunteers/documents/"));
  await page.locator('input[type="file"]').first().setInputFiles({
    name: "citizenship.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  const [sent, uploaded] = await Promise.all([request_, upload]);
  expect(uploaded.status()).toBe(201);
  const body = sent.postDataBuffer() ?? Buffer.alloc(0);
  expect(body.includes(Buffer.from("citizenship scan")), "the browser must not send the plaintext").toBe(false);
  const docId = ((await uploaded.json()) as { id: string }).id;
  await expect(page.getByText("Encrypted and stored privately")).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 3: how you'll help.
  await page.getByRole("checkbox", { name: "Research" }).click();
  await page.locator("#skills").fill("Reading court judgments and summarising them.");
  await page.locator("#hours").fill("5");
  const start = new Date(Date.now() + 7 * 864e5).toISOString().slice(0, 10);
  await page.locator("#startDate").fill(start);
  await page.locator("#why").fill("I want public records about corruption to be easy for anyone to find.");
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 4: disclosure.
  await page.getByText("None of these apply to me").click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 5: review and sign (typed signature must match the name).
  await page.getByText("I confirm all of the above.").click();
  await page.getByText(/I have read this Agreement, I understand it/).click();
  await page.locator("#typed-sig").fill("Sita Sharma");
  const submitted = page.waitForResponse((r) => r.url().includes("/api/volunteers/applications/"));
  await page.getByRole("button", { name: "I agree and sign" }).click();
  const res = await submitted;
  expect(res.status()).toBe(201);
  const { reference } = (await res.json()) as { reference: string };
  await expect(page.getByText("Thank you, Sita!")).toBeVisible();

  // The thank-you and the team notification landed in the fake outbox.
  await expect.poll(async () => (await outbox(request, email)).some((m) => m.body.includes(reference))).toBe(true);
  await expect
    .poll(async () => (await outbox(request, "team@e2e.test")).some((m) => m.subject.includes(reference)))
    .toBe(true);

  // Admin fetch of the stored document: ciphertext only, and the test HR key opens it.
  const d = (await fetchAsUser(page, "admin", docId)).body as {
    ciphertext: string;
    wrappedKey: string;
    iv: string;
    application: string;
  };
  expect(d.application).toBe(reference);
  const blob = Buffer.from(d.ciphertext, "base64");
  expect(blob.equals(PDF)).toBe(false);
  const aesKey = privateDecrypt(
    { key: createPrivateKey(readFileSync(KEY_PATH)), padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" },
    Buffer.from(d.wrappedKey, "base64"),
  );
  const decipher = createDecipheriv("aes-256-gcm", aesKey, Buffer.from(d.iv, "base64"));
  decipher.setAuthTag(blob.subarray(blob.length - 16));
  const plain = Buffer.concat([decipher.update(blob.subarray(0, blob.length - 16)), decipher.final()]);
  expect(plain.equals(PDF)).toBe(true);
});

test("expired code and too many attempts are explained", async ({ page, request }) => {
  const email = unique();
  await openAndRequestCode(page, email);
  const code = await latestCode(request, email);
  const wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 4; i++) {
    await typeCode(page, wrong);
    await expect(page.getByText("That code doesn't match")).toBeVisible();
  }
  await typeCode(page, wrong);
  await expect(page.getByText("Too many tries. Send a new code.")).toBeVisible();

  const other = unique();
  await page.getByRole("button", { name: "Change email" }).click();
  await page.getByRole("dialog").locator("#verify-email").fill(other);
  await page.getByRole("button", { name: "Email me a code" }).click();
  const otherCode = await latestCode(request, other);
  await request.post("/api/volunteers/test/expire-codes/", { data: { email: other } });
  await typeCode(page, otherCode);
  await expect(page.getByText("That code has expired. Send a new one.")).toBeVisible();
});

test("asking again within a minute is rate-limited", async ({ page }) => {
  const email = unique();
  await openAndRequestCode(page, email);
  await page.getByRole("button", { name: "Change email" }).click();
  await page.getByRole("dialog").locator("#verify-email").fill(email);
  await page.getByRole("button", { name: "Email me a code" }).click();
  await expect(page.getByText("Wait a minute before asking for another code.")).toBeVisible();
});

test("wrong file type and oversized files are refused before upload", async ({ page, request }) => {
  const email = unique();
  await openAndRequestCode(page, email);
  await typeCode(page, await latestCode(request, email));
  await expect(page).toHaveURL(/\/volunteer\/apply\/?$/);
  await page.locator("#fullName").fill("Sita Sharma");
  await fillDateAD(page, "dob", "1998-04-12");
  await page.getByRole("radio", { name: "Female" }).click();
  await page.locator("#phone").fill("9841234567");
  await page.locator("#currentAddress").fill("Lalitpur");
  await page.getByRole("button", { name: "Continue" }).click();

  let uploads = 0;
  page.on("request", (r) => r.url().includes("/api/volunteers/documents/") && uploads++);
  const input = page.locator('input[type="file"]').first();
  await input.setInputFiles({ name: "id.gif", mimeType: "image/gif", buffer: Buffer.from("GIF89a" + "0".repeat(2000)) });
  await expect(page.getByText("Use a JPG, PNG or PDF.")).toBeVisible();
  await input.setInputFiles({
    name: "big.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(10 * 1024 * 1024 + 1)]),
  });
  await expect(page.getByText("That file is over 10 MB.")).toBeVisible();
  expect(uploads).toBe(0);
});

test("the form cannot be reached or submitted without verification", async ({ page, request }) => {
  await page.goto("/volunteer/apply/");
  await expect(page).toHaveURL(/\/volunteer\/\?apply=1/);
  await expect(page.getByRole("dialog").locator("#verify-email")).toBeVisible();
  const res = await request.post("/api/volunteers/applications/", { data: { token: "forged" } });
  expect([400, 401]).toContain(res.status());
});

test("only the admin role can fetch a stored ID", async ({ page, request }) => {
  // A real stored document, so a 404 below means "hidden", not "missing".
  const email = unique();
  await request.post("/api/volunteers/email-code/", { data: { email } });
  const code = await latestCode(request, email);
  const { token } = await (await request.post("/api/volunteers/email-code/verify/", { data: { email, code } })).json();
  const pem = (await (await request.get("/api/volunteers/config/")).json()) as { keyId: string };
  const upload = await request.post("/api/volunteers/documents/", {
    multipart: {
      token,
      side: "front",
      keyId: pem.keyId,
      wrappedKey: Buffer.alloc(384, 1).toString("base64"),
      iv: Buffer.alloc(12, 2).toString("base64"),
      contentType: "application/pdf",
      file: { name: "id.bin", mimeType: "application/octet-stream", buffer: Buffer.alloc(2048, 3) },
    },
  });
  expect(upload.status()).toBe(201);
  const docId = ((await upload.json()) as { id: string }).id;

  await page.goto("/");
  expect([403, 404]).toContain((await fetchAsUser(page, null, docId)).status);
  expect([403, 404]).toContain((await fetchAsUser(page, "caseworker", docId)).status);
  expect((await fetchAsUser(page, "admin", docId)).status).toBe(200);
});
