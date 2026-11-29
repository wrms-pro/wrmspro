import 'dotenv/config'
import { db } from '../src/lib/db'
import { DEMO_ORG_ID, DEMO_ORG_NAME, DEMO_PORTAL_SLUG } from '../src/lib/ensure-demo-user'

export async function renameDemoWorkshop() {
  console.log(`==================================================`)
  console.log(`Targeted Demo Workshop Rename`)
  console.log(`Target Organization ID : ${DEMO_ORG_ID}`)
  console.log(`New Workshop Name      : ${DEMO_ORG_NAME}`)
  console.log(`==================================================\n`)

  if (DEMO_ORG_ID !== 'cmmh0vczm0000oiyan37vuyqf') {
    throw new Error('FAIL-CLOSED SAFETY ABORT: DEMO_ORG_ID constant does not match the dedicated demo tenant!')
  }

  const existingOrg = await db.organization.findUnique({
    where: { id: DEMO_ORG_ID },
    select: { id: true, portalSlug: true, name: true },
  })

  if (!existingOrg) {
    console.log(`Demo organization ${DEMO_ORG_ID} not found in database. It will be initialized on first boot.`)
    return
  }

  if (existingOrg.portalSlug !== DEMO_PORTAL_SLUG || existingOrg.id !== 'cmmh0vczm0000oiyan37vuyqf') {
    throw new Error(`FAIL-CLOSED SAFETY ABORT: Organization ${DEMO_ORG_ID} is not verified as demo tenant!`)
  }

  console.log(`Discovered current workshop name: "${existingOrg.name}"`)

  // 1. Update Organization name
  const updatedOrg = await db.organization.update({
    where: { id: DEMO_ORG_ID },
    data: { name: DEMO_ORG_NAME },
    select: { id: true, name: true, portalSlug: true },
  })

  console.log(`Successfully updated organization record to: "${updatedOrg.name}"`)

  // 2. Update workshop.name in AppSetting
  await db.appSetting.upsert({
    where: { organizationId_key: { organizationId: DEMO_ORG_ID, key: 'workshop.name' } },
    update: { value: DEMO_ORG_NAME },
    create: {
      organizationId: DEMO_ORG_ID,
      key: 'workshop.name',
      value: DEMO_ORG_NAME,
      userId: 'IqcAL6GKoedJNO8Xi6UJkCM5YZqgS9uU',
    },
  })

  // 3. Update portal.description in AppSetting
  await db.appSetting.upsert({
    where: { organizationId_key: { organizationId: DEMO_ORG_ID, key: 'portal.description' } },
    update: {
      value:
        'Welcome to Demo WRMS Pro Workshop Customer Portal. View service history, track repair progress, approve quotes, and manage stored tyres.',
    },
    create: {
      organizationId: DEMO_ORG_ID,
      key: 'portal.description',
      value:
        'Welcome to Demo WRMS Pro Workshop Customer Portal. View service history, track repair progress, approve quotes, and manage stored tyres.',
      userId: 'IqcAL6GKoedJNO8Xi6UJkCM5YZqgS9uU',
    },
  })

  console.log(`Successfully updated workshop settings to: "${DEMO_ORG_NAME}"`)
}

if (process.argv[1]?.endsWith('rename-demo-workshop.ts')) {
  renameDemoWorkshop()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Rename failed:', err)
      process.exit(1)
    })
}
