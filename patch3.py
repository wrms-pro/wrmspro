import re

with open("src/app/(authenticated)/settings/team/team-settings.tsx", "r", encoding="utf-8") as f:
    content = f.read()

create_org = """
function CreateOrgCard() {
  const t = useTranslations('settings')
  const modal = useGlassModal()
  const [loading, setLoading] = useState(false)
  const [orgName, setOrgName] = useState('')

  const handleCreateOrg = async () => {
    if (!orgName.trim()) return
    setLoading(true)
    const result = await createOrganization({ name: orgName })
    if (result.success) {
      toast.success(t('team.orgCreated'))
    } else {
      modal.open('error', 'Error', result.error || t('team.failedCreateOrg'))
    }
    setLoading(false)
  }

  return (
    <AppCard icon={Users} title={t('team.createOrg')} contentClassName="space-y-4">
      <p className="text-sm text-muted-foreground">{t('team.createOrgDescription')}</p>
      <div className="flex items-end gap-3">
        <div className="flex-1 space-y-2">
          <Label>{t('team.orgName')}</Label>
          <Input
            placeholder={t('team.orgNamePlaceholder')}
            value={orgName}
            onChange={(e) => setOrgName(e.target.value)}
          />
        </div>
        <Button onClick={handleCreateOrg} disabled={loading || !orgName.trim()}>
          {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {t('team.create')}
        </Button>
      </div>
    </AppCard>
  )
}
"""

invite_member = """
function InviteMemberForm({ roles }: { roles: RoleData[] }) {
  const t = useTranslations('settings')
  const confirm = useConfirm()
  const modal = useGlassModal()
  const [loading, setLoading] = useState(false)
  const [inviteEmail, setInviteEmail] = useState('')
  const [inviteRole, setInviteRole] = useState<string>('member')
  const [inviteRoleId, setInviteRoleId] = useState<string | null>(null)

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!inviteEmail.trim()) return
    setLoading(true)
    const result = await inviteMember({
      email: inviteEmail,
      role: inviteRole,
      roleId: inviteRoleId || undefined,
    })
    if (result.success) {
      const data = result.data as { invited: boolean; userNotFound?: boolean }
      if (data.userNotFound) {
        const emailToInvite = inviteEmail
        const roleToInvite = inviteRole
        setLoading(false)
        const ok = await confirm({
          title: t('team.userNotFoundTitle'),
          description: t('team.userNotFoundDescription', { email: emailToInvite }),
          confirmLabel: t('team.sendInvitation'),
        })
        if (ok) {
          setLoading(true)
          const sendResult = await sendInvitation({
            email: emailToInvite,
            role: roleToInvite,
            roleId: inviteRoleId || undefined,
          })
          if (sendResult.success) {
            setInviteEmail('')
            modal.open(
              'success',
              t('team.invitationSentTitle'),
              t('team.invitationSentDescription', { email: emailToInvite })
            )
          } else {
            modal.open('error', 'Error', sendResult.error || t('team.failedSendInvitation'))
          }
          setLoading(false)
        }
      } else {
        setInviteEmail('')
        modal.open('success', t('team.invite'), t('team.invited'))
      }
    } else {
      modal.open('error', 'Error', result.error || t('team.failedInvite'))
    }
    setLoading(false)
  }

  return (
    <form onSubmit={handleInvite} className="flex items-end gap-3 border-t pt-4">
      <div className="flex-1 space-y-2">
        <Label>{t('team.inviteByEmail')}</Label>
        <Input
          type="email"
          placeholder={t('team.inviteEmailPlaceholder')}
          value={inviteEmail}
          onChange={(e) => setInviteEmail(e.target.value)}
          required
        />
      </div>
      <Select
        value={inviteRoleId ? `custom:${inviteRoleId}` : inviteRole}
        onValueChange={(v) => {
          if (v.startsWith('custom:')) {
            const id = v.replace('custom:', '')
            setInviteRole('member')
            setInviteRoleId(id)
          } else {
            setInviteRole(v)
            setInviteRoleId(null)
          }
        }}
      >
        <SelectTrigger className="w-36">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="admin">{t('team.admin')}</SelectItem>
          <SelectItem value="member">{t('team.member')}</SelectItem>
          {roles.length > 0 && (
            <>
              <SelectSeparator />
              {roles.map((r) => (
                <SelectItem key={r.id} value={`custom:${r.id}`}>
                  {r.name}
                </SelectItem>
              ))}
            </>
          )}
        </SelectContent>
      </Select>
      <Button type="submit" disabled={loading || !inviteEmail.trim()}>
        {loading ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Plus className="mr-1 h-4 w-4" />
        )}
        {t('team.invite')}
      </Button>
    </form>
  )
}
"""

content = content.replace("export function TeamSettings", create_org + "\n" + invite_member + "\nexport function TeamSettings")

# Replace org state inside TeamSettings
content = re.sub(r'\s*const \[orgName, setOrgName\] = useState\(\'\'\)', '', content)
content = re.sub(r'\s*const \[inviteEmail, setInviteEmail\] = useState\(\'\'\)', '', content)
content = re.sub(r'\s*const \[inviteRole, setInviteRole\] = useState<string>\(\'member\'\)', '', content)
content = re.sub(r'\s*const \[inviteRoleId, setInviteRoleId\] = useState<string \| null>\(null\)', '', content)
content = re.sub(r'\s*const \[loading, setLoading\] = useState\(false\)', '', content)

# Remove router.refresh globally
content = re.sub(r'^\s*router\.refresh\(\)\r?\n', '', content, flags=re.MULTILINE)

# Replace the handler bodies with empty or extract them
create_org_body = r'\s*const handleCreateOrg = async \(\) => \{[\s\S]*?setLoading\(false\)\r?\n\s*\}'
invite_body = r'\s*const handleInvite = async \(e: React\.FormEvent\) => \{[\s\S]*?setLoading\(false\)\r?\n\s*\}'

content = re.sub(create_org_body, '', content)
content = re.sub(invite_body, '', content)

# Replace the components
create_jsx = r'<AppCard icon=\{Users\} title=\{t\(\'team\.createOrg\'\)\} contentClassName="space-y-4">[\s\S]*?</AppCard>'
content = re.sub(create_jsx, '<CreateOrgCard />', content)

invite_jsx = r'<form onSubmit=\{handleInvite\} className="flex items-end gap-3 border-t pt-4">[\s\S]*?</form>'
content = re.sub(invite_jsx, '<InviteMemberForm roles={roles} />', content)

with open("src/app/(authenticated)/settings/team/team-settings.tsx", "w", encoding="utf-8") as f:
    f.write(content)
