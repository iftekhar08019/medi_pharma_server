const express = require("express");

const cors = require("cors");
const dotenv = require("dotenv");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
dotenv.config();
// Stripe setup
const stripe = require('stripe')(process.env.PAYMENT_GATEWAY_KEY);
console.log(process.env.PAYMENT_GATEWAY_KEY);


const app = express();
const port = process.env.PORT || 5003;

const uri = `mongodb+srv://${process.env.DB_USERNAME}:${process.env.DB_PASSWORD}@joy.yesj3gy.mongodb.net/?retryWrites=true&w=majority&appName=Joy`;

app.use(cors());
app.use(express.json());

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  },
});
async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    await client.connect();
    const database = client.db("Medi_Pharma");
    const usersCollection = database.collection("users");
    const advertisementsCollection = database.collection("advertisements");
    const productsCollection = database.collection("products");

    app.post("/users", async (req, res) => {
      const email = req.body.email;
      const userExists = await usersCollection.findOne({ email });
      if (userExists) {
        // update last log in
        return res
          .status(200)
          .send({ message: "User already exists", inserted: false });
      }
      const user = req.body;
      const result = await usersCollection.insertOne(user);
      res.send(result);
    });
    app.get("/products", async (req, res) => {
      try {
        const products = await productsCollection.find().toArray();
        res.status(200).json(products);
      } catch (error) {
        res
          .status(500)
          .json({ message: "Failed to fetch products", error: error.message });
      }
    });

    // Endpoint to create a payment intent
    app.post("/create-payment-intent", async (req, res) => {
      try {
        const { amount, currency } = req.body; // amount in cents, e.g., 500 = $5.00
        if (!amount || !currency) {
          return res
            .status(400)
            .json({ error: "Amount and currency are required." });
        }
        const paymentIntent = await stripe.paymentIntents.create({
          amount,
          currency,
        });
        res.json({ clientSecret: paymentIntent.client_secret });
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    app.get("/advertisements", async (req, res) => {
      try {
        const advertisements = await advertisementsCollection.find().toArray();
        res.status(200).json(advertisements);
      } catch (error) {
        res.status(500).json({
          message: "Failed to fetch advertisements",
          error: error.message,
        });
      }
    });
  } finally {
  }
}
run().catch(console.dir);

app.get("/", (req, res) => {
  res.send("Welcome to Medi_Pharma API!");
});

app.listen(port, () => {
  console.log(`Medi_Pharma API listening on port ${port}`);
});
