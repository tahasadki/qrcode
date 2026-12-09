import { chromium } from 'playwright';

async function testOwnerTouristFlow() {
  console.log('🧪 Testing Owner Dashboard + Tourist Call Flow...');

  const browser = await chromium.launch({
    channel: 'msedge',
    headless: true,
    args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']
  });

  const ctxTourist = await browser.newContext({ permissions: ['camera', 'microphone'] });
  const ctxOwner = await browser.newContext({ permissions: ['camera', 'microphone'] });

  const pageTourist = await ctxTourist.newPage();
  const pageOwner = await ctxOwner.newPage();

  const roomId = 'riad-guest-' + Date.now();

  console.log('1️⃣ Host opens Dashboard (owner.html)...');
  await pageOwner.goto('http://127.0.0.1:5000/owner.html');
  // Click Demo Login button to bypass password check
  await pageOwner.click('#demoLoginBtn');
  console.log('   ✅ Host logged in to Dashboard');

  console.log('2️⃣ Tourist initiates call from contact page to call.html...');
  await pageTourist.goto(`http://127.0.0.1:5000/call.html?room=${roomId}&lang=en`);
  console.log('   ✅ Tourist room created, waiting for host...');

  console.log('3️⃣ Verifying incoming call appears on Host Dashboard...');
  await pageOwner.waitForFunction((id) => {
    return document.querySelector(`button[data-room="${id}"]`);
  }, roomId, { timeout: 15000 });
  console.log('   ✅ Host Dashboard received live incoming call alert!');

  console.log('4️⃣ Host clicks Accept Call...');
  const acceptBtn = await pageOwner.$(`button[data-room="${roomId}"]`);
  await acceptBtn.click();

  console.log('5️⃣ Waiting for WebRTC P2P ICE connection...');
  await Promise.all([
    pageTourist.waitForFunction(() => {
      const el = document.getElementById('connStateDisplay');
      return el && (el.textContent === 'connected' || el.textContent === 'completed');
    }, { timeout: 20000 }),
    pageOwner.waitForFunction(() => {
      const el = document.getElementById('ownerStatusText');
      return el && el.textContent.includes('متصل');
    }, { timeout: 20000 })
  ]);
  console.log('   ✅ Host and Tourist are WebRTC CONNECTED!');

  console.log('6️⃣ Host sends Moroccan hospitality phrase: "واش بغيتي أتاي منعنع؟"...');
  const teaChip = await pageOwner.$('button[data-phrase="واش بغيتي أتاي منعنع؟"]');
  await teaChip.click();

  console.log('7️⃣ Checking that Tourist received English translation: "Would you like some Moroccan mint tea?"...');
  await pageTourist.waitForFunction(() => {
    const el = document.getElementById('hostTransText');
    return el && el.textContent.toLowerCase().includes('tea');
  }, { timeout: 10000 });

  const touristReceived = await pageTourist.evaluate(() => document.getElementById('hostTransText')?.textContent);
  console.log('   🌐 Tourist received:', touristReceived);

  // Clean up room by hanging up
  await pageOwner.click('#ownerEndBtn');
  await pageTourist.waitForFunction(() => (document.getElementById('statusText')?.textContent || '').includes('انتهت'), { timeout: 10000 });

  await browser.close();
  console.log('\n🏆 COMPLETE SUCCESS: Tourist and Moroccan Host interactive flow is 100% verified and working!');
}

testOwnerTouristFlow().catch(err => {
  console.error('Owner flow test error:', err);
  process.exit(1);
});
