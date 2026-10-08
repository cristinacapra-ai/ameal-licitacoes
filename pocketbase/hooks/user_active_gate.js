// F1-T048 / SPEC-1-107 — inactive accounts cannot authenticate.
// Collection filter is mandatory so this never gates Skip platform superuser login.
onRecordAuthWithPasswordRequest((e) => {
  if (e.record && e.record.get('active') === false) {
    return e.badRequestError('Conta inativa.')
  }
  return e.next()
}, 'users')
