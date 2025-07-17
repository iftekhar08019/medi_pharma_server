const express = require('express')

const cors = require('cors')
const dotenv = require('dotenv')
const { MongoClient, ServerApiVersion, ObjectId } = require('mongodb');


dotenv.config();
const app = express()
const port = process.env.PORT || 5000;

const uri = `mongodb+srv://${process.env.DB_USERNAME}:${process.env.DB_PASSWORD}@joy.yesj3gy.mongodb.net/?retryWrites=true&w=majority&appName=Joy`;

app.use(cors());
app.use(express.json());

app.get('/', (req, res) => {
  res.send('Welcome to Medi_Pharma API!')
})

app.listen(port, () => {
  console.log(`Medi_Pharma API listening on port ${port}`)
})

const client = new MongoClient(uri, {
  serverApi: {
    version: ServerApiVersion.v1,
    strict: true,
    deprecationErrors: true,
  }
});
async function run() {
  try {
    // Connect the client to the server	(optional starting in v4.7)
    await client.connect();
    // Send a ping to confirm a successful connection
    await client.db("admin").command({ ping: 1 });
    console.log("Pinged your deployment. You successfully connected to MongoDB!");
  } finally {
  
  }
}
run().catch(console.dir);
