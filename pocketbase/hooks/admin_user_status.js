// F1-T048 / SPEC-1-107 — ADMIN-only synthetic-account status control.
// Server-side role check is mandatory; collection API rules alone do not model admin operations.
routerAdd(
  'POST',
  '/backend/v1/admin/users/{id}/status',
  (e) => {
    if (!e.auth || e.auth.get('profile') !== 'ADMIN') {
      return e.forbiddenError('Somente ADMIN pode alterar o status de contas.')
    }
    const body = e.requestInfo().body || {}
    if (typeof body.active !== 'boolean') {
      return e.badRequestError('Campo active deve ser booleano.')
    }
    let target
    try {
      target = $app.findRecordById('users', e.request.pathValue('id'))
    } catch (_) {
      return e.notFoundError('Conta não encontrada.')
    }
    if (target.get('profile') !== 'USUARIO') {
      return e.forbiddenError('Esta prova permite alterar apenas uma conta USUARIO sintética.')
    }
    target.set('active', body.active)
    try {
      $app.save(target)
    } catch (err) {
      $app.logger().error('f1t048_admin_status failed', 'error', String(err))
      return e.internalServerError('Não foi possível alterar o status da conta.')
    }
    return e.json(200, { id: target.id, active: target.get('active') })
  },
  $apis.requireAuth(),
)
