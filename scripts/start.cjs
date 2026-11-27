const path = require("node:path");
process.env.HOSTNAME = process.env.HOSTNAME || "127.0.0.1";
process.env.QUIZ_DB_PATH = path.resolve(
  process.env.QUIZ_DB_PATH || "data/quiz.db",
);
require(path.resolve(".next/standalone/server.js"));
