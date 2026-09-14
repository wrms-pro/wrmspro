import { escapeHtml } from '@/lib/escape-html'

type EmailOptions = {
  headerText?: string
  primaryColor?: string
  workshopName?: string
  workshopPhone?: string
  previewText?: string
  hideFooter?: boolean
}

/**
 * Wraps HTML content in a premium, modern, robust email layout.
 * Designed to look great in Outlook, Gmail, Apple Mail, etc.
 */
export function wrapEmail(contentHtml: string, options: EmailOptions = {}): string {
  const primaryColor = options.primaryColor || '#0f172a' // Default slate-900
  const workshopName = options.workshopName || 'WRMS Pro'
  const workshopPhone = options.workshopPhone || ''
  const previewText = options.previewText || ''

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(options.headerText || workshopName)}</title>
  <style>
    body {
      margin: 0;
      padding: 0;
      -webkit-text-size-adjust: 100%;
      -ms-text-size-adjust: 100%;
      background-color: #f8fafc;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    }
    table {
      border-spacing: 0;
      mso-table-lspace: 0pt;
      mso-table-rspace: 0pt;
    }
    td {
      padding: 0;
    }
    img {
      border: 0;
      -ms-interpolation-mode: bicubic;
    }
    a {
      text-decoration: none;
      color: ${primaryColor};
    }
    .container {
      width: 100%;
      max-width: 600px;
      margin: 0 auto;
    }
    .card {
      background-color: #ffffff;
      border-radius: 8px;
      box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06);
      overflow: hidden;
      margin-top: 32px;
      margin-bottom: 32px;
    }
    .header {
      background-color: ${primaryColor};
      padding: 32px 40px;
      text-align: center;
    }
    .header h1 {
      margin: 0;
      color: #ffffff;
      font-size: 24px;
      font-weight: 600;
      letter-spacing: -0.5px;
    }
    .content {
      padding: 40px;
      color: #334155;
      font-size: 16px;
      line-height: 1.6;
    }
    .content h2 {
      margin-top: 0;
      color: #0f172a;
      font-size: 20px;
      font-weight: 600;
    }
    .button {
      display: inline-block;
      background-color: ${primaryColor};
      color: #ffffff !important;
      font-weight: 500;
      padding: 12px 24px;
      border-radius: 6px;
      text-decoration: none;
      margin: 24px 0;
      text-align: center;
    }
    .footer {
      padding: 32px 40px;
      background-color: #f1f5f9;
      color: #64748b;
      font-size: 14px;
      text-align: center;
      border-top: 1px solid #e2e8f0;
    }
    .footer p {
      margin: 8px 0;
    }
    .preview-text {
      display: none;
      font-size: 1px;
      line-height: 1px;
      max-height: 0px;
      max-width: 0px;
      opacity: 0;
      overflow: hidden;
      mso-hide: all;
      font-family: sans-serif;
    }
  </style>
</head>
<body>
  ${
    previewText
      ? `
  <!-- Preview Text -->
  <div class="preview-text">
    ${escapeHtml(previewText)}
    &nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;
  </div>`
      : ''
  }

  <div style="background-color: #f8fafc; padding: 20px 0;">
    <table class="container" role="presentation" border="0" cellpadding="0" cellspacing="0">
      <tr>
        <td>
          <div class="card">
            ${
              options.headerText
                ? `
            <div class="header">
              <h1>${escapeHtml(options.headerText)}</h1>
            </div>`
                : ''
            }
            
            <div class="content">
              ${contentHtml}
            </div>

            ${
              !options.hideFooter
                ? `
            <div class="footer">
              <p><strong>${escapeHtml(workshopName)}</strong></p>
              ${workshopPhone ? `<p>${escapeHtml(workshopPhone)}</p>` : ''}
              <p style="margin-top: 16px; font-size: 12px; color: #94a3b8;">
                This email was sent by ${workshopName} using WRMS Pro.
              </p>
            </div>`
                : ''
            }
          </div>
        </td>
      </tr>
    </table>
  </div>
</body>
</html>`
}

/**
 * Formats a call-to-action button for use inside wrapEmail content.
 */
export function emailButton(text: string, href: string): string {
  return `<a href="${href}" class="button" target="_blank">${text}</a>`
}
