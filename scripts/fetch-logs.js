const AWS = require('aws-sdk');
const cloudwatchlogs = new AWS.CloudWatchLogs({ region: 'eu-north-1' });

async function getLogs() {
  const logGroupName = '/aws/amplify/d3shghjn35n2dr';
  
  // Get latest log stream
  const streams = await cloudwatchlogs.describeLogStreams({
    logGroupName,
    orderBy: 'LastEventTime',
    descending: true,
    limit: 5
  }).promise();
  
  if (streams.logStreams.length === 0) {
    console.log("No log streams found");
    return;
  }
  
  for (const stream of streams.logStreams) {
    console.log(`\n--- Stream: ${stream.logStreamName} ---`);
    const events = await cloudwatchlogs.getLogEvents({
      logGroupName,
      logStreamName: stream.logStreamName,
      limit: 50,
      startFromHead: false
    }).promise();
    
    for (const event of events.events) {
      if (event.message.includes("Error") || event.message.includes("error") || event.message.includes("Exception") || event.message.includes("⨯")) {
        console.log(new Date(event.timestamp).toISOString(), event.message);
      }
    }
  }
}

getLogs().catch(console.error);
