migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('_pb_users_auth_')
    // F1-T048 / SPEC-1-107: close public signup — account creation only by ADMIN (superuser).
    collection.createRule = null
    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('_pb_users_auth_')
    // Restore the previous public default.
    collection.createRule = ''
    app.save(collection)
  },
)
