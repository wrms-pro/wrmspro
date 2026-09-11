const { execSync } = require('child_process');
const output = execSync('aws amplify get-job --app-id d3shghjn35n2dr --branch-name main --job-id 25 --region eu-north-1 --query "job.steps"').toString();
const steps = JSON.parse(output);
const buildStep = steps.find(s => s.stepName === 'BUILD');
if (buildStep && buildStep.logUrl) {
  const https = require('https');
  https.get(buildStep.logUrl, (res) => {
    let data = '';
    res.on('data', (chunk) => data += chunk);
    res.on('end', () => {
      require('fs').writeFileSync('job25_build_log.txt', data);
      console.log('Downloaded build log. Total length:', data.length);
    });
  });
} else {
  console.log('No build log URL found.');
}


