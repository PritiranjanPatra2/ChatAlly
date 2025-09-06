import express from "express";
import "dotenv/config";
import connectDb from "./db/db.js";

import cors from "cors";
import authRoute from "./routes/authRoute.js";
import chatRoute from "./routes/chatRoute.js"

const app = express();
const port = process.env.PORT || 5173;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cors({ origin: "*", credentials: true }));

app.get("/", (req, res) => {
  res.send("Server is running");
});

await connectDb();

app.use('/api/auth', authRoute);
app.use('/api/chat', chatRoute);

app.listen(port, () => {
  console.log(`🚀 Server is running on port ${port}`);
});
