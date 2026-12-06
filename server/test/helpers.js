import { once } from "node:events";
import mongoose from "mongoose";

export async function listen(app) {
  const server = app.listen(0);
  await once(server, "listening");
  return {
    url: `http://localhost:${server.address().port}`,
    close: () => server.close(),
  };
}

// Calls the API like one browser would, keeping its cookie between calls.
// headers go out with every call, like the Time-Zone one from api().
export function visitor(url, headers) {
  let cookie = "";

  return async function call(method, path, body) {
    const res = await fetch(url + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        ...headers,
      },
      body: JSON.stringify(body),
    });
    const setCookie = res.headers.get("set-cookie");
    if (setCookie) [cookie] = setCookie.split(";");

    return {
      status: res.status,
      body: await res.json().catch(() => null),
      setCookie,
      cookie,
    };
  };
}

// Connects to a database of its own, so a test run never sees real data. Its
// skip is for describe(), to leave the tests out when MongoDB isn't there.
export async function connectTestDatabase() {
  const uri = process.env.MONGODB_URI ?? "mongodb://127.0.0.1:27017";
  try {
    await mongoose.connect(uri, {
      dbName: `habit-tracker-test-${process.pid}`,
      serverSelectionTimeoutMS: 2000,
    });
    return { skip: false };
  } catch (err) {
    return { skip: `no database (${err.message})` };
  }
}

// Collection by collection, because Atlas's "Read and write to any database" role
// can't drop a database.
export async function dropTestDatabase() {
  try {
    // Mongoose may still be creating them in the background.
    const models = Object.values(mongoose.models);
    await Promise.allSettled(models.map((model) => model.init()));
    const collections = await mongoose.connection.db.collections();
    await Promise.all(collections.map((collection) => collection.drop()));
  } finally {
    await mongoose.disconnect();
  }
}
