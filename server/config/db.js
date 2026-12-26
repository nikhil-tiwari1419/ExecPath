import mongoose from "mongoose";
import config from "./config.js";

async function connectDb() {
   try {
      await mongoose.connect(config.MONGO_URI, {
         dbName: "ExecPath"
      })
      console.log("Database connected ✔️")
      console.log("Database name", mongoose.connection.name)
   } catch (error) {
      console.error("error in connect ing database", error)
      process.exit(1)
   }
}

export default connectDb;
