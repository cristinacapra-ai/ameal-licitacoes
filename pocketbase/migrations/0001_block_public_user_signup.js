migrate(
  (app) => {
    const collection = app.findCollectionByNameOrId('_pb_users_auth_')
    // Keep the existing account-authentication rules unchanged; close only public account creation.
    collection.createRule = null
    app.save(collection)
  },
  (app) => {
    const collection = app.findCollectionByNameOrId('_pb_users_auth_')
    // Restore the public default that existed before this migration.
    collection.createRule = ''
    app.save(collection)
  },
)
