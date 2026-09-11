const { execSync } = require('child_process');

function check() {
  try {
    const out = execSync('aws amplify get-job --app-id d3shghjn35n2dr --branch-name main --job-id 2 --query "job.summary.status" --output text').toString().trim();
    if (out === 'SUCCEED' || out === 'FAILED') {
      console.log('JOB FINISHED:', out);
      process.exit(0);
    }
    console.log('Status:', out);
  } catch(e) {
    console.error(e.message);
  }
}

setInterval(check, 10000);
check();
