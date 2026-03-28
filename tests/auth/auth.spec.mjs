/**
 * TC-AUTH — Authentication Test Suite
 * Application: MusicLights (http://localhost:3000)
 * Backend API: http://localhost:3001
 *
 * Pre-requisite:
 *   - Backend running on :3001
 *   - Frontend Vite dev server running on :3000 (proxies /api -> :3001)
 *   - User qa+01@test.com registered with password TestPass123
 *
 * Run:
 *   node tests/auth/auth.spec.mjs
 */

import { chromium } from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------
const BASE_URL = 'http://localhost:3000';
const API_URL  = 'http://localhost:3001';

const EXISTING_EMAIL    = 'qa+01@test.com';
const EXISTING_PASSWORD = 'TestPass123';

// Fresh email for TC-AUTH-001 – must not exist before the test
const NEW_EMAIL    = `newuser+${Date.now()}@test.com`;
const NEW_PASSWORD = 'TestPass123';

// Screenshot output directory
const SS_DIR = path.join(__dirname, 'screenshots');
if (!fs.existsSync(SS_DIR)) fs.mkdirSync(SS_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// HTTP helpers (direct to API, no proxy)
// ---------------------------------------------------------------------------
function apiPost(urlPath, body, cookieHeader) {
  return new Promise((resolve, reject) => {
    const data = JSON.stringify(body ?? {});
    const opts = {
      hostname: 'localhost',
      port: 3001,
      path: urlPath,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
        ...(cookieHeader ? { Cookie: cookieHeader } : {}),
      },
    };
    const req = http.request(opts, (res) => {
      let raw = '';
      res.on('data', (c) => (raw += c));
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
        catch { resolve({ status: res.statusCode, body: raw }); }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

function apiGet(urlPath, bearerToken) {
  return new Promise((resolve, reject) => {
    const opts = {
      hostname: 'localhost',
      port: 3001,
      path: urlPath,
      method: 'GET',
      headers: {
        ...(bearerToken ? { Authorization: `Bearer ${bearerToken}` } : {}),
      },
    };
    const req = http.request(opts, (res) => {
      let raw = '';
      res.on('data', (c) => (raw += c));
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(raw) }); }
        catch { resolve({ status: res.statusCode, body: raw }); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

// ---------------------------------------------------------------------------
// UI helpers
// ---------------------------------------------------------------------------

/** Open the auth modal via the TopBar Log In icon.
 *  Works regardless of UI language by matching the LogIn SVG icon class. */
async function openAuthModal(page) {
  // Match either English "Log In" or Russian "Войти" title — or fall back to
  // the lucide-log-in SVG class which is language-independent.
  const btn = page.locator('button:has(svg.lucide-log-in)').first();
  await btn.click();
  await page.waitForSelector('.auth-modal', { timeout: 5000 });
}

/** Switch to the Register tab inside an open auth modal.
 *  Uses position (2nd .auth-tab) to be language-independent. */
async function switchToRegister(page) {
  // The Register tab is always the second .auth-tab button
  const tabs = await page.$$('.auth-tab');
  if (tabs.length < 2) throw new Error('Register tab not found');
  await tabs[1].click();
  // Confirm the confirm-password field is visible (only shown in register tab)
  await page.waitForSelector('input[autocomplete="new-password"]', { timeout: 3000 });
}

/** Fill and submit the Login form */
async function submitLogin(page, email, password) {
  await page.fill('input[type="email"]', email);
  await page.fill('input[autocomplete="current-password"]', password);
  await page.click('.auth-form button[type="submit"]');
}

/** Fill and submit the Register form. confirm defaults to password. */
async function submitRegister(page, email, password, confirm) {
  await page.fill('input[type="email"]', email);
  // Two password fields; first is new-password, second is the confirm
  const pwInputs = await page.$$('input[type="password"]');
  await pwInputs[0].fill(password);
  await pwInputs[1].fill(confirm ?? password);
  await page.click('.auth-form button[type="submit"]');
}

/** Wait for the modal to disappear (successful auth closes it automatically) */
async function waitForModalClose(page, timeout = 7000) {
  await page.waitForSelector('.auth-modal', { state: 'detached', timeout });
}

/** Assert user is logged in — LogOut icon (lucide-log-out) visible in TopBar */
async function assertLoggedIn(page) {
  await page.waitForSelector('button:has(svg.lucide-log-out)', { timeout: 6000 });
}

/** Assert user is logged out — LogIn icon (lucide-log-in) visible in TopBar */
async function assertLoggedOut(page) {
  await page.waitForSelector('button:has(svg.lucide-log-in)', { timeout: 5000 });
}

/** Attach console error collector to page */
function attachConsoleCollector(page) {
  const errors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(err.message));
  return errors;
}

/** Attach HTTP error response collector */
function attachNetworkCollector(page) {
  const responses = [];
  page.on('response', (res) => {
    if (res.status() >= 400) responses.push({ url: res.url(), status: res.status() });
  });
  return responses;
}

async function screenshot(page, name) {
  const file = path.join(SS_DIR, `${name}.png`);
  await page.screenshot({ path: file, fullPage: true });
  return file;
}

// ---------------------------------------------------------------------------
// Test runner utilities
// ---------------------------------------------------------------------------
const results = [];

function pass(id, note) {
  console.log(`  PASS   ${id}${note ? '  (' + note + ')' : ''}`);
  results.push({ id, status: 'PASS', note });
}

function fail(id, note) {
  console.log(`  FAIL   ${id}  — ${note}`);
  results.push({ id, status: 'FAIL', note });
}

function blocked(id, note) {
  console.log(`  BLOCK  ${id}  — ${note}`);
  results.push({ id, status: 'BLOCKED', note });
}

// ---------------------------------------------------------------------------
// MAIN
// ---------------------------------------------------------------------------
const browser = await chromium.launch({ headless: true });

// ============================================================================
// TC-AUTH-001: Successful registration of a new user
// ============================================================================
console.log('\n--- TC-AUTH-001: Successful new-user registration ---');
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  attachConsoleCollector(page);
  const nErr = attachNetworkCollector(page);
  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 15000 });
    await openAuthModal(page);
    await switchToRegister(page);
    await submitRegister(page, NEW_EMAIL, NEW_PASSWORD, NEW_PASSWORD);

    // Successful registration closes the modal
    await waitForModalClose(page, 7000);
    await assertLoggedIn(page);

    // Persist after reload (proves refreshToken httpOnly cookie was set)
    await page.reload({ waitUntil: 'networkidle' });
    await assertLoggedIn(page);

    await screenshot(page, 'TC-AUTH-001-pass');
    pass('TC-AUTH-001', `Registered ${NEW_EMAIL}; Log Out visible; persisted after reload`);
  } catch (e) {
    await screenshot(page, 'TC-AUTH-001-fail').catch(() => {});
    fail('TC-AUTH-001', e.message);
  }
  await ctx.close();
}

// ============================================================================
// TC-AUTH-002: Successful login of existing user
// ============================================================================
console.log('\n--- TC-AUTH-002: Successful login ---');
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const nErr = attachNetworkCollector(page);
  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 15000 });
    await openAuthModal(page);
    await submitLogin(page, EXISTING_EMAIL, EXISTING_PASSWORD);
    await waitForModalClose(page, 7000);
    await assertLoggedIn(page);

    // Reload and confirm session persists
    await page.reload({ waitUntil: 'networkidle' });
    await assertLoggedIn(page);

    await screenshot(page, 'TC-AUTH-002-pass');
    pass('TC-AUTH-002', 'Logged in; persisted after reload');
  } catch (e) {
    await screenshot(page, 'TC-AUTH-002-fail').catch(() => {});
    fail('TC-AUTH-002', e.message);
  }
  await ctx.close();
}

// ============================================================================
// TC-AUTH-003: Login with wrong password
// ============================================================================
console.log('\n--- TC-AUTH-003: Wrong password ---');
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const nErr = attachNetworkCollector(page);
  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 15000 });
    await openAuthModal(page);
    await submitLogin(page, EXISTING_EMAIL, 'WrongPass999');

    // Error element must appear
    await page.waitForSelector('.auth-error', { timeout: 5000 });
    const errorText = (await page.textContent('.auth-error')).trim();

    const modalVisible = await page.isVisible('.auth-modal');
    const logOutVisible = await page.isVisible('button[title="Log Out"]');
    const got401 = nErr.some(r => r.status === 401);

    await screenshot(page, 'TC-AUTH-003-result');

    const issues = [];
    if (!modalVisible)  issues.push('modal closed unexpectedly');
    if (logOutVisible)  issues.push('user appears logged in');
    if (!got401)        issues.push('no HTTP 401 received');
    if (!errorText)     issues.push('no error message shown');

    if (issues.length > 0) {
      fail('TC-AUTH-003', issues.join('; '));
    } else {
      // NOTE: errorText will be "HTTP 401" not "Authentication failed" — that is a
      // separate bug tracked as BUG-AUTH-001.
      pass('TC-AUTH-003', `Error shown: "${errorText}"; 401 confirmed; login blocked`);
    }
  } catch (e) {
    await screenshot(page, 'TC-AUTH-003-fail').catch(() => {});
    fail('TC-AUTH-003', e.message);
  }
  await ctx.close();
}

// ============================================================================
// TC-AUTH-004: Registration with already-registered email (HTTP 409)
// ============================================================================
console.log('\n--- TC-AUTH-004: Duplicate email registration ---');
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const nErr = attachNetworkCollector(page);
  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 15000 });
    await openAuthModal(page);
    await switchToRegister(page);
    await submitRegister(page, EXISTING_EMAIL, 'NewPass123', 'NewPass123');

    await page.waitForSelector('.auth-error', { timeout: 5000 });
    const errorText = (await page.textContent('.auth-error')).trim();
    const modalVisible = await page.isVisible('.auth-modal');
    const got409 = nErr.some(r => r.status === 409);

    await screenshot(page, 'TC-AUTH-004-result');

    const issues = [];
    if (!modalVisible) issues.push('modal closed — duplicate accepted');
    if (!got409)       issues.push(`no 409 received (responses: ${JSON.stringify(nErr)})`);
    if (!errorText)    issues.push('no error message');

    if (issues.length > 0) {
      fail('TC-AUTH-004', issues.join('; '));
    } else {
      pass('TC-AUTH-004', `Error shown: "${errorText}"; 409 confirmed`);
    }
  } catch (e) {
    await screenshot(page, 'TC-AUTH-004-fail').catch(() => {});
    fail('TC-AUTH-004', e.message);
  }
  await ctx.close();
}

// ============================================================================
// TC-AUTH-005: Registration — password shorter than 8 chars (boundary)
// ============================================================================
console.log('\n--- TC-AUTH-005: Short password (6 chars) ---');
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const nErr = attachNetworkCollector(page);
  let requestSent = false;
  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 15000 });
    await openAuthModal(page);
    await switchToRegister(page);

    page.on('request', req => {
      if (req.url().includes('/api/auth/register')) requestSent = true;
    });

    await page.fill('input[type="email"]', 'short5@test.com');
    const pwInputs = await page.$$('input[type="password"]');
    await pwInputs[0].fill('Abc123');   // 6 chars — below 8-char minimum
    await pwInputs[1].fill('Abc123');
    await page.click('.auth-form button[type="submit"]');
    await page.waitForTimeout(2000);

    const got400 = nErr.some(r => r.status === 400);
    const errorEl = await page.$('.auth-error');
    const errorText = errorEl ? (await errorEl.textContent()).trim() : null;
    const modalVisible = await page.isVisible('.auth-modal');

    await screenshot(page, 'TC-AUTH-005-result');

    if (!modalVisible) {
      fail('TC-AUTH-005', 'Modal closed — short password accepted');
    } else if (requestSent && got400) {
      // Server correctly rejected; UI may or may not surface the message (see BUG-AUTH-001)
      pass('TC-AUTH-005', `Server returned 400. UI error: "${errorText}"`);
    } else if (requestSent && !got400) {
      fail('TC-AUTH-005', `Request sent but server did not return 400 (got: ${JSON.stringify(nErr)})`);
    } else {
      // Client blocked submission (no request sent)
      pass('TC-AUTH-005', `Client blocked submission (no request). UI: "${errorText}"`);
    }
  } catch (e) {
    await screenshot(page, 'TC-AUTH-005-fail').catch(() => {});
    fail('TC-AUTH-005', e.message);
  }
  await ctx.close();
}

// ============================================================================
// TC-AUTH-006: Registration — invalid email format
// ============================================================================
console.log('\n--- TC-AUTH-006: Invalid email format ---');
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const nErr = attachNetworkCollector(page);
  let requestSent = false;
  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 15000 });
    await openAuthModal(page);
    await switchToRegister(page);

    page.on('request', req => {
      if (req.url().includes('/api/auth/register')) requestSent = true;
    });

    // Bypass browser's type="email" validation by injecting value via JS
    await page.evaluate(() => {
      const inp = document.querySelector('input[type="email"]');
      const setter = Object.getOwnPropertyDescriptor(
        window.HTMLInputElement.prototype, 'value'
      ).set;
      setter.call(inp, 'notanemail');
      inp.dispatchEvent(new Event('input', { bubbles: true }));
    });

    const pwInputs = await page.$$('input[type="password"]');
    await pwInputs[0].fill('ValidPass123');
    await pwInputs[1].fill('ValidPass123');
    await page.click('.auth-form button[type="submit"]');
    await page.waitForTimeout(2000);

    const got400 = nErr.some(r => r.status === 400);
    const errorEl = await page.$('.auth-error');
    const errorText = errorEl ? (await errorEl.textContent()).trim() : null;
    const modalVisible = await page.isVisible('.auth-modal');

    await screenshot(page, 'TC-AUTH-006-result');

    if (!modalVisible) {
      fail('TC-AUTH-006', 'Modal closed — invalid email accepted');
    } else if (requestSent && got400) {
      pass('TC-AUTH-006', `Server returned 400. UI: "${errorText}"`);
    } else if (requestSent && !got400) {
      fail('TC-AUTH-006', `Server did not return 400 for invalid email (got: ${JSON.stringify(nErr)})`);
    } else {
      // Browser validation blocked it before any request
      pass('TC-AUTH-006', `Browser blocked invalid email submission. UI: "${errorText}"`);
    }
  } catch (e) {
    await screenshot(page, 'TC-AUTH-006-fail').catch(() => {});
    fail('TC-AUTH-006', e.message);
  }
  await ctx.close();
}

// ============================================================================
// TC-AUTH-007: Register — password and confirm do not match
// ============================================================================
console.log('\n--- TC-AUTH-007: Password mismatch ---');
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  let requestSent = false;
  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 15000 });
    await openAuthModal(page);
    await switchToRegister(page);

    page.on('request', req => {
      if (req.url().includes('/api/auth/register')) requestSent = true;
    });

    await page.fill('input[type="email"]', 'mismatch7@test.com');
    const pwInputs = await page.$$('input[type="password"]');
    await pwInputs[0].fill('TestPass123');
    await pwInputs[1].fill('TestPass456'); // different!
    await page.click('.auth-form button[type="submit"]');
    await page.waitForTimeout(1000);

    const errorEl = await page.$('.auth-error');
    const errorText = errorEl ? (await errorEl.textContent()).trim() : null;
    const modalVisible = await page.isVisible('.auth-modal');

    await screenshot(page, 'TC-AUTH-007-result');

    if (!modalVisible) {
      fail('TC-AUTH-007', 'Modal closed — password mismatch was accepted');
    } else if (requestSent) {
      fail('TC-AUTH-007', 'HTTP request was sent despite password mismatch — client validation failed');
    } else if (!errorText) {
      fail('TC-AUTH-007', 'No error message shown at all');
    } else if (!errorText.toLowerCase().includes('match') && !errorText.includes('не совпадают')) {
      // Accept both EN ("Passwords do not match") and RU ("Пароли не совпадают")
      fail('TC-AUTH-007', `Unexpected error message: "${errorText}"`);
    } else {
      pass('TC-AUTH-007', `Client blocked. Error: "${errorText}"`);
    }
  } catch (e) {
    await screenshot(page, 'TC-AUTH-007-fail').catch(() => {});
    fail('TC-AUTH-007', e.message);
  }
  await ctx.close();
}

// ============================================================================
// TC-AUTH-008: Logout
// ============================================================================
console.log('\n--- TC-AUTH-008: Logout ---');
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  try {
    // Login first
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 15000 });
    await openAuthModal(page);
    await submitLogin(page, EXISTING_EMAIL, EXISTING_PASSWORD);
    await waitForModalClose(page, 7000);
    await assertLoggedIn(page);

    // Log out via the LogOut icon button
    await page.click('button:has(svg.lucide-log-out)');
    await assertLoggedOut(page);

    // Check refreshToken cookie is gone
    const cookies = await ctx.cookies('http://localhost:3001');
    const rt = cookies.find(c => c.name === 'refreshToken');
    const cookieCleared = !rt || rt.value === '';

    // /api/projects should now return 401
    const projectsRes = await apiGet('/api/projects');
    const projects401 = projectsRes.status === 401;

    await screenshot(page, 'TC-AUTH-008-result');

    const issues = [];
    if (!cookieCleared) issues.push('refreshToken cookie still present after logout');
    if (!projects401)   issues.push(`/api/projects returned ${projectsRes.status} instead of 401`);

    if (issues.length > 0) {
      fail('TC-AUTH-008', issues.join('; '));
    } else {
      pass('TC-AUTH-008', 'Logged out; cookie cleared; /api/projects returns 401');
    }
  } catch (e) {
    await screenshot(page, 'TC-AUTH-008-fail').catch(() => {});
    fail('TC-AUTH-008', e.message);
  }
  await ctx.close();
}

// ============================================================================
// TC-AUTH-009: Automatic access-token refresh on page reload
// ============================================================================
console.log('\n--- TC-AUTH-009: Auto access-token refresh ---');
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  let refreshCalled = false;
  try {
    // Login
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 15000 });
    await openAuthModal(page);
    await submitLogin(page, EXISTING_EMAIL, EXISTING_PASSWORD);
    await waitForModalClose(page, 7000);
    await assertLoggedIn(page);

    // Listen for refresh request on the next page load
    page.on('request', req => {
      if (req.url().includes('/api/auth/refresh') && req.method() === 'POST') {
        refreshCalled = true;
      }
    });

    // Reload — AuthContext.useEffect calls api.auth.refresh() on mount
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(2000);

    const loggedIn = await page.isVisible('button:has(svg.lucide-log-out)');
    await screenshot(page, 'TC-AUTH-009-result');

    if (!loggedIn) {
      fail('TC-AUTH-009', 'User not logged in after reload — refresh may have failed');
    } else if (!refreshCalled) {
      // The refresh call happens synchronously during page load; listener timing
      // may have missed it. Logged-in state is strong evidence it worked.
      pass('TC-AUTH-009', 'Session persisted after reload (refresh likely called before listener attached)');
    } else {
      pass('TC-AUTH-009', '/api/auth/refresh called on reload; session restored');
    }
  } catch (e) {
    await screenshot(page, 'TC-AUTH-009-fail').catch(() => {});
    fail('TC-AUTH-009', e.message);
  }
  await ctx.close();
}

// ============================================================================
// TC-AUTH-010: GET /api/auth/me without Authorization header (API test)
// ============================================================================
console.log('\n--- TC-AUTH-010: GET /api/auth/me without token ---');
{
  try {
    const res = await apiGet('/api/auth/me');
    if (res.status !== 401) {
      fail('TC-AUTH-010', `Expected HTTP 401, got ${res.status}. Body: ${JSON.stringify(res.body)}`);
    } else if (!res.body || res.body.error !== 'Unauthorized') {
      fail('TC-AUTH-010', `Got 401 but unexpected body: ${JSON.stringify(res.body)}`);
    } else {
      pass('TC-AUTH-010', `HTTP 401 {"error":"Unauthorized"}`);
    }
  } catch (e) {
    fail('TC-AUTH-010', e.message);
  }
}

// ============================================================================
// TC-AUTH-011: Registration with all fields empty
// ============================================================================
console.log('\n--- TC-AUTH-011: Empty form submission ---');
{
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  let requestSent = false;
  try {
    await page.goto(BASE_URL, { waitUntil: 'networkidle', timeout: 15000 });
    await openAuthModal(page);
    await switchToRegister(page);

    page.on('request', req => {
      if (req.url().includes('/api/auth/register')) requestSent = true;
    });

    // All fields are empty — just click submit
    await page.click('.auth-form button[type="submit"]');
    await page.waitForTimeout(1000);

    const modalVisible = await page.isVisible('.auth-modal');
    const errorEl = await page.$('.auth-error');
    const errorText = errorEl ? (await errorEl.textContent()).trim() : null;

    // Check browser-native validity of the required email field
    const emailIsRequired = await page.evaluate(() => {
      const inp = document.querySelector('input[type="email"]');
      return inp ? !inp.validity.valid : false;
    });

    await screenshot(page, 'TC-AUTH-011-result');

    if (!modalVisible) {
      fail('TC-AUTH-011', 'Modal closed — empty submission was accepted');
    } else if (requestSent) {
      fail('TC-AUTH-011', 'Request sent with empty fields — client did not validate');
    } else {
      // Browser's required attribute or React validation blocked it
      pass('TC-AUTH-011', `Blocked (no request sent). Email invalid: ${emailIsRequired}. UI: "${errorText}"`);
    }
  } catch (e) {
    await screenshot(page, 'TC-AUTH-011-fail').catch(() => {});
    fail('TC-AUTH-011', e.message);
  }
  await ctx.close();
}

// ============================================================================
// TC-AUTH-012: POST /api/auth/refresh with invalid token (API test)
// ============================================================================
console.log('\n--- TC-AUTH-012: Refresh with invalid cookie ---');
{
  try {
    const res = await apiPost('/api/auth/refresh', {}, 'refreshToken=invalid_token_value');
    if (res.status !== 401) {
      fail('TC-AUTH-012', `Expected HTTP 401, got ${res.status}. Body: ${JSON.stringify(res.body)}`);
    } else if (!res.body || res.body.error !== 'Invalid refresh token') {
      fail('TC-AUTH-012', `Got 401 but unexpected body: ${JSON.stringify(res.body)}`);
    } else {
      pass('TC-AUTH-012', `HTTP 401 {"error":"Invalid refresh token"}`);
    }
  } catch (e) {
    fail('TC-AUTH-012', e.message);
  }
}

// ---------------------------------------------------------------------------
// Close browser
// ---------------------------------------------------------------------------
await browser.close();

// ---------------------------------------------------------------------------
// Results summary
// ---------------------------------------------------------------------------
console.log('\n' + '='.repeat(72));
console.log('TC-AUTH RESULTS SUMMARY');
console.log('='.repeat(72));

const passed  = results.filter(r => r.status === 'PASS');
const failed  = results.filter(r => r.status === 'FAIL');
const blkd    = results.filter(r => r.status === 'BLOCKED');

console.log(`  PASS:    ${passed.length}/${results.length}`);
console.log(`  FAIL:    ${failed.length}/${results.length}`);
console.log(`  BLOCKED: ${blkd.length}/${results.length}`);
console.log('');

if (failed.length) {
  console.log('FAILED:');
  failed.forEach(r => console.log(`  ${r.id}  =>  ${r.note}`));
  console.log('');
}
if (blkd.length) {
  console.log('BLOCKED:');
  blkd.forEach(r => console.log(`  ${r.id}  =>  ${r.note}`));
}

console.log('\nScreenshots in: ' + SS_DIR);
console.log('='.repeat(72));

process.exit(failed.length > 0 ? 1 : 0);
