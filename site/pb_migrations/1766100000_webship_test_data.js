/// <reference path="../pb_data/types.d.ts" />
// The test data of the suite: the settings of the app (its name, its address,
// the mail catcher as its mail server), two collections with their API rules,
// and their records. The accounts are not here: the build writes them
// (site/bin/site.mjs), so that no password is ever in a file of the repository.
migrate((app) => {
  const settings = app.settings();
  settings.meta.appName = "Webship test app";
  settings.meta.appURL = $os.getenv("PB_APP_URL") || "http://127.0.0.1:8090";
  settings.meta.senderName = "Webship test app";
  settings.meta.senderAddress = "noreply@example.com";
  // The mail catcher of the project (Mailpit, in the web container).
  settings.smtp.enabled = true;
  settings.smtp.host = $os.getenv("PB_SMTP_HOST") || "127.0.0.1";
  settings.smtp.port = parseInt($os.getenv("PB_SMTP_PORT") || "1025", 10);
  settings.smtp.tls = false;
  app.save(settings);

  // Categories: anyone may read them; only a superuser may change them.
  const categories = new Collection({
    type: "base",
    name: "categories",
    listRule: "",
    viewRule: "",
    createRule: null,
    updateRule: null,
    deleteRule: null,
    fields: [
      { name: "name", type: "text", required: true, max: 100 },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
    indexes: ["CREATE UNIQUE INDEX idx_categories_name ON categories (name)"],
  });
  app.save(categories);

  // Posts: a visitor reads the published ones; a signed-in member reads them
  // all and may add one; only a superuser may change or delete one.
  const posts = new Collection({
    type: "base",
    name: "posts",
    listRule: "status = 'published' || @request.auth.id != ''",
    viewRule: "status = 'published' || @request.auth.id != ''",
    createRule: "@request.auth.collectionName = 'users'",
    updateRule: null,
    deleteRule: null,
    fields: [
      { name: "title", type: "text", required: true, min: 3, max: 200 },
      { name: "status", type: "select", required: true, maxSelect: 1, values: ["draft", "published"] },
      { name: "category", type: "relation", collectionId: categories.id, maxSelect: 1, cascadeDelete: false },
      { name: "body", type: "editor" },
      { name: "views", type: "number", min: 0, onlyInt: true },
      { name: "featured", type: "bool" },
      { name: "cover", type: "file", maxSelect: 1, maxSize: 1048576, mimeTypes: [] },
      { name: "created", type: "autodate", onCreate: true, onUpdate: false },
      { name: "updated", type: "autodate", onCreate: true, onUpdate: true },
    ],
  });
  app.save(posts);

  const ids = {};
  for (const name of ["News", "Guides", "Releases"]) {
    const record = new Record(categories);
    record.set("name", name);
    app.save(record);
    ids[name] = record.id;
  }
  const rows = [
    ["Welcome to the test app", "published", "News", 120, true],
    ["Getting started", "published", "Guides", 85, false],
    ["Writing a good test", "published", "Guides", 42, false],
    ["Release notes 1.0", "published", "Releases", 300, true],
    ["Plans for the next release", "draft", "Releases", 0, false],
    ["An unfinished guide", "draft", "Guides", 0, false],
  ];
  for (const [title, status, category, views, featured] of rows) {
    const record = new Record(posts);
    record.set("title", title);
    record.set("status", status);
    record.set("category", ids[category]);
    record.set("body", "<p>" + title + ".</p>");
    record.set("views", views);
    record.set("featured", featured);
    app.save(record);
  }
}, (app) => {
  for (const name of ["posts", "categories"]) {
    try {
      app.delete(app.findCollectionByNameOrId(name));
    } catch (e) {
      // Already gone.
    }
  }
});
