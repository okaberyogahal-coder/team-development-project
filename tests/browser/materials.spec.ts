import {test, expect, type Page} from '@playwright/test';
import {randomUUID} from 'node:crypto';

async function register(page: Page, origin: string, nickname: string) {
  const password = 'materials-test-password-123';
  const response = await page.request.post('/api/account/signup', {headers: {Origin: origin}, data: {
    email: `material-${randomUUID()}@example.invalid`, password, confirmation: password,
    nickname, avatar: 'cat', gender: 'male', age: 35, adult: true, terms: true, privacy: true,
    interests: [], teaches: [], wantsToLearn: [], strengths: '', goal: '',
  }});
  expect(response.status()).toBe(200);
  expect((await response.json()).signedIn).toBe(true);
}

function samplePdf() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 300] >>',
  ];
  let document = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = document.length;
    document += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = document.length;
  document += `xref\n0 4\n0000000000 65535 f \n${offsets.map(offset => `${String(offset).padStart(10, '0')} 00000 n \n`).join('')}`;
  return Buffer.from(`${document}trailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}

test('Japanese material drafts and files stay private until the owner publishes them', async ({page, browser, context, baseURL}, info) => {
  if (!baseURL) throw new Error('A local materials test URL is required');
  await page.goto('/materials/manage');
  await expect(page).toHaveURL(/\/login\?next=materials-manage$/);
  await register(page, baseURL, '教材の投稿者');
  const second = await browser.newContext({baseURL});
  try {
    const reader = await second.newPage();
    await register(reader, baseURL, '教材の閲覧者');
    await page.goto('/materials/manage');
    await page.getByRole('link', {name: '新しい教材をつくる'}).click();
    const titleField = page.getByRole('textbox', {name: '題名'});
    const description = page.getByRole('textbox', {name: '説明'});
    const ime = await context.newCDPSession(page);
    const title = `日本語の教材 ${randomUUID().slice(0, 6)}`;
    await titleField.focus();
    await ime.send('Input.imeSetComposition', {text: 'にほんご', selectionStart: 4, selectionEnd: 4});
    await ime.send('Input.insertText', {text: title});
    await description.focus();
    await ime.send('Input.imeSetComposition', {text: 'せつめい', selectionStart: 4, selectionEnd: 4});
    await ime.send('Input.insertText', {text: '教材の説明'});
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('2行目です。');
    await page.getByLabel('種類', {exact: true}).selectOption('DOCUMENT');
    await page.getByRole('button', {name: '下書き保存'}).click();
    await expect(page.getByRole('heading', {name: '教材を編集'})).toBeVisible();
    const id = new URL(page.url()).pathname.split('/').at(-1)!;
    const item = `/api/materials/${id}`;
    const metadata = {title, description: '教材の説明\n2行目です。', category: '暮らしの知恵', kind: 'DOCUMENT'};
    expect((await page.request.post(item, {headers: {Origin: baseURL}, data: {...metadata, action: 'save', version: 0}})).ok()).toBe(true);
    expect((await page.request.post(item, {headers: {Origin: baseURL}, data: {...metadata, action: 'publish', version: 1}})).status()).toBe(409);
    expect((await reader.request.post(item, {headers: {Origin: baseURL}, data: {...metadata, action: 'save', version: 1}})).status()).toBe(404);
    await reader.goto('/materials');
    await expect(reader.getByRole('link', {name: title})).toHaveCount(0);
    await page.goto('/materials/manage');
    await page.getByRole('link', {name: title}).click();
    await expect(titleField).toHaveValue(title);
    await expect(description).toHaveValue(metadata.description);
    await expect(page.getByRole('button', {name: '公開する'})).toBeDisabled();

    const bytes = samplePdf();
    const uploadHeaders = {Origin: baseURL, 'Content-Type': 'application/pdf', 'X-Material-Version': '1'};
    expect((await reader.request.put(`${item}/file`, {headers: uploadHeaders, data: bytes})).status()).toBe(404);
    expect((await page.request.put(`${item}/file`, {headers: uploadHeaders, data: Buffer.from('invalid')})).status()).toBe(415);
    await page.getByLabel('資料ファイル').setInputFiles({name: 'sample.pdf', mimeType: 'application/pdf', buffer: bytes});
    await page.getByRole('button', {name: 'ファイルを送信する'}).click();
    const preview = page.getByRole('link', {name: 'PDFを開く（別のタブ）'});
    await expect(preview).toBeVisible();
    const file = (await preview.getAttribute('href'))!;
    expect(await (await page.request.get(file)).body()).toEqual(bytes);
    expect((await reader.request.get(file)).status()).toBe(404);
    await page.screenshot({path: info.outputPath('material-editor.png'), fullPage: true});

    await page.getByRole('button', {name: '公開する'}).click();
    await expect(page.getByRole('status')).toContainText('教材を公開しました。');
    await reader.goto(`/materials?category=${encodeURIComponent(metadata.category)}`);
    await reader.getByRole('link', {name: title}).click();
    await expect(reader.getByRole('heading', {name: title})).toBeVisible();
    expect(await (await reader.request.get(file)).body()).toEqual(bytes);
    expect((await reader.request.get(`/api/ai-navi/materials/${id}`)).status()).toBe(200);
    expect((await page.request.put(`${item}/file`, {headers: {...uploadHeaders, 'X-Material-Version': '3'}, data: Buffer.from('broken replacement')})).status()).toBe(415);
    expect(await (await reader.request.get(file)).body()).toEqual(bytes);
    expect((await page.request.post(item, {headers: {Origin: baseURL}, data: {...metadata, action: 'save', version: 2}})).status()).toBe(409);

    await page.getByRole('button', {name: '非公開にする'}).click();
    await expect(page.getByRole('status')).toContainText('教材を非公開にしました。');
    expect((await reader.request.get(file)).status()).toBe(404);
    expect((await reader.request.get(`/api/ai-navi/materials/${id}`)).status()).toBe(404);
    expect(await (await page.request.get(file)).body()).toEqual(bytes);

    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', {name: '教材を削除する'}).click();
    await expect(page).toHaveURL(/\/materials\/manage$/);
    await expect(page.getByRole('link', {name: title})).toHaveCount(0);
    expect((await page.request.get(file)).status()).toBe(404);
  } finally { await second.close(); }
});
