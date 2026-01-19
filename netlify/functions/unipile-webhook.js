const https = require('https');
const { URL } = require('url');

exports.handler = async (event, context) => {
  // Only accept POST requests
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      body: JSON.stringify({ error: 'Method not allowed' })
    };
  }

  try {
    // Parse the incoming webhook data from Unipile
    const data = JSON.parse(event.body);
    const { AccountStatus } = data;

    console.log('Received webhook:', JSON.stringify(data, null, 2));

    // Check if this is an Instagram account
    if (!AccountStatus || AccountStatus.account_type !== 'INSTAGRAM') {
      console.log('Not an Instagram account, ignoring');
      return {
        statusCode: 200,
        body: JSON.stringify({ message: 'Not an Instagram account' })
      };
    }

    // Check if this is a disconnection status
    const disconnectStatuses = ['CREDENTIALS', 'ERROR', 'STOPPED', 'DELETED'];
    if (!disconnectStatuses.includes(AccountStatus.message)) {
      console.log('Not a disconnect status, ignoring');
      return {
        statusCode: 200,
        body: JSON.stringify({ message: 'Not a disconnect status' })
      };
    }

    // Get Slack webhook URL from environment variable
    const slackWebhookUrl = process.env.SLACK_WEBHOOK_URL;
    
    if (!slackWebhookUrl) {
      console.error('SLACK_WEBHOOK_URL not configured');
      return {
        statusCode: 500,
        body: JSON.stringify({ error: 'Slack webhook not configured' })
      };
    }

    // Map account IDs to Instagram page names
    const accountNames = {
      'fFgMI5H2Q_q1Q5pmIAoFJQ': 'Go Fetch',
      'n9WqIZPXQG6XvvsVik76mQ': 'Happiest',
      'pFGcACUfQ0-RdtyfHPnRMg': 'ItsGoneViral',
      'rjIk88TqQ8WHs0N37hmbXA': 'Get Lost',
      'xZKVnRdYTcKcPQU4YzWACg': 'Ark Media'
    };

    const pageName = accountNames[AccountStatus.account_id] || 'Unknown Page';

    // Create a nice Slack message
    const statusEmoji = {
      'CREDENTIALS': '🔑',
      'ERROR': '❌',
      'STOPPED': '⏸️',
      'DELETED': '🗑️'
    };

    const statusDescriptions = {
      'CREDENTIALS': 'Invalid or missing credentials',
      'ERROR': 'Unexpected error during sync',
      'STOPPED': 'Synchronization stopped',
      'DELETED': 'Account was deleted'
    };

    const slackMessage = {
      text: `🚨 Instagram Account Disconnected - ${pageName}`,
      blocks: [
        {
          type: "header",
          text: {
            type: "plain_text",
            text: `${statusEmoji[AccountStatus.message]} ${pageName} Alert`,
            emoji: true
          }
        },
        {
          type: "section",
          fields: [
            {
              type: "mrkdwn",
              text: `*Page Name:*\n${pageName}`
            },
            {
              type: "mrkdwn",
              text: `*Status:*\n${AccountStatus.message}`
            },
            {
              type: "mrkdwn",
              text: `*Issue:*\n${statusDescriptions[AccountStatus.message]}`
            },
            {
              type: "mrkdwn",
              text: `*Time:*\n${new Date().toLocaleString()}`
            }
          ]
        }
      ]
    };

    // Send to Slack using native https module
    const slackUrl = new URL(slackWebhookUrl);
    const postData = JSON.stringify(slackMessage);

    const options = {
      hostname: slackUrl.hostname,
      path: slackUrl.pathname,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(postData)
      }
    };

    // Promise wrapper for https request
    const sendToSlack = () => {
      return new Promise((resolve, reject) => {
        const req = https.request(options, (res) => {
          let responseBody = '';
          
          res.on('data', (chunk) => {
            responseBody += chunk;
          });
          
          res.on('end', () => {
            if (res.statusCode === 200) {
              resolve(responseBody);
            } else {
              reject(new Error(`Slack API error: ${res.statusCode} - ${responseBody}`));
            }
          });
        });

        req.on('error', (e) => {
          reject(e);
        });

        req.write(postData);
        req.end();
      });
    };

    await sendToSlack();
    
    console.log('Successfully sent notification to Slack');

    return {
      statusCode: 200,
      body: JSON.stringify({ 
        message: 'Notification sent to Slack',
        account_id: AccountStatus.account_id,
        status: AccountStatus.message
      })
    };

  } catch (error) {
    console.error('Error processing webhook:', error);
    
    return {
      statusCode: 500,
      body: JSON.stringify({ 
        error: 'Internal server error',
        details: error.message 
      })
    };
  }
};