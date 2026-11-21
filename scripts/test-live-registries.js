const https = require('https');
const nodemailer = require('nodemailer');

function get(url, headers = {}) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const req = https.get(url, { headers: { 'User-Agent': 'WRMS-Pro-Audit/1.0', ...headers }, timeout: 8000 }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        resolve({
          url,
          status: res.statusCode,
          headers: res.headers,
          durationMs: Date.now() - t0,
          data
        });
      });
    });
    req.on('timeout', () => { req.destroy(); resolve({ url, error: 'TIMEOUT' }); });
    req.on('error', (err) => resolve({ url, error: err.message }));
  });
}

async function testEmailBehavior() {
  console.log('\n--- 4. Testing SMTP_SECURE Logic ---');
  // Examine nodemailer transporter behavior with port 465 and port 587
  const port465SecureTrue = nodemailer.createTransport({ host: 'smtp.example.com', port: 465, secure: true });
  const port465SecureFalse = nodemailer.createTransport({ host: 'smtp.example.com', port: 465, secure: false });
  const port587SecureTrue = nodemailer.createTransport({ host: 'smtp.example.com', port: 587, secure: true });
  const port587SecureFalse = nodemailer.createTransport({ host: 'smtp.example.com', port: 587, secure: false });

  console.log('Port 465 + secure:true -> direct TLS:', port465SecureTrue.options.secure);
  console.log('Port 465 + secure:false -> explicit non-TLS (invalid for port 465):', port465SecureFalse.options.secure);
  console.log('Port 587 + secure:true -> direct TLS on STARTTLS port (causes hang/failure):', port587SecureTrue.options.secure);
  console.log('Port 587 + secure:false -> STARTTLS upgrade on connect (correct for 587):', port587SecureFalse.options.secure);
}

async function testRdwLinks() {
  console.log('\n--- 3. Testing RDW Website Links ---');
  const res = await get('https://www.rdw.nl/over-rdw/dienstverlening/open-data');
  console.log('RDW Website Status:', res.status);
  if (res.data) {
    const matches = res.data.match(/https?:\/\/[^\s\"\'<>]+/g) || [];
    const openDataLinks = matches.filter(m => m.includes('data') || m.includes('kenteken') || m.includes('opendata'));
    console.log('RDW Discovered Data Links:', [...new Set(openDataLinks)].slice(0, 5));
  }
}

async function run() {
  await testRdwLinks();
  await testEmailBehavior();
}

run();
