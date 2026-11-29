export interface UserSessionInfo {
  id: string
  ipAddress: string | null
  userAgent: string | null
  createdAt: Date
  updatedAt: Date
  expiresAt: Date
  isCurrent: boolean
  browser: string
  os: string
  deviceType: 'desktop' | 'mobile' | 'tablet'
}

export function parseUserAgent(uaString: string | null): {
  browser: string
  os: string
  deviceType: 'desktop' | 'mobile' | 'tablet'
} {
  if (!uaString) return { browser: 'Unknown Browser', os: 'Unknown OS', deviceType: 'desktop' }
  const ua = uaString.toLowerCase()

  let os = 'Unknown OS'
  if (ua.includes('iphone') || ua.includes('ipad') || ua.includes('ios')) os = 'iOS'
  else if (ua.includes('windows')) os = 'Windows'
  else if (ua.includes('macintosh') || ua.includes('mac os')) os = 'macOS'
  else if (ua.includes('android')) os = 'Android'
  else if (ua.includes('linux')) os = 'Linux'

  let deviceType: 'desktop' | 'mobile' | 'tablet' = 'desktop'
  if (ua.includes('ipad') || (ua.includes('android') && !ua.includes('mobile'))) {
    deviceType = 'tablet'
  } else if (ua.includes('mobile') || ua.includes('iphone') || ua.includes('ipod')) {
    deviceType = 'mobile'
  }

  let browser = 'Unknown Browser'
  if (ua.includes('edg/')) browser = 'Microsoft Edge'
  else if (ua.includes('chrome/') && !ua.includes('edg/')) browser = 'Google Chrome'
  else if (ua.includes('firefox/')) browser = 'Mozilla Firefox'
  else if (ua.includes('safari/') && !ua.includes('chrome/')) browser = 'Apple Safari'
  else if (ua.includes('opera') || ua.includes('opr/')) browser = 'Opera'

  return { browser, os, deviceType }
}
