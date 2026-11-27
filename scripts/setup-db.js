require("./register-ts.cjs");
const { database } = require("../lib/core/database.ts");
database().close();
console.log("空資料庫已初始化；既有資料不會重設。");
