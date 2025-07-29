const express = require("express");

const cors = require("cors");
const dotenv = require("dotenv");
const { MongoClient, ServerApiVersion, ObjectId } = require("mongodb");
dotenv.config();
// Stripe setup
const stripe = require("stripe")(process.env.PAYMENT_GATEWAY_KEY);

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
    const paymentsCollection = database.collection("payments");
    const categoryCollection = database.collection("categories");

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
    app.get("/users", async (req, res) => {
      try {
        const users = await usersCollection.find().toArray();
        res.status(200).json(users);
      } catch (error) {
        res
          .status(500)
          .json({ message: "Failed to fetch users", error: error.message });
      }
    });
    // Get a user's role by email
    app.get("/users/:email/role", async (req, res) => {
      try {
        const { email } = req.params;
        if (!email)
          return res.status(400).json({ message: "Email is required" });

        const user = await usersCollection.findOne({ email });
        if (!user) return res.status(404).json({ message: "User not found" });

        // Send only the role
        res.json({ role: user.role || "user" });
      } catch (error) {
        res
          .status(500)
          .json({ message: "Failed to fetch user role", error: error.message });
      }
    });

    // PATCH /users/:id/role
    app.patch("/users/:id/role", async (req, res) => {
      try {
        const { id } = req.params;
        const { role } = req.body;
        if (!role) return res.status(400).json({ message: "Role is required" });

        const result = await usersCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { role } }
        );
        if (result.modifiedCount === 1) {
          res.json({ success: true, role });
        } else {
          res.status(404).json({ message: "User not found or role unchanged" });
        }
      } catch (error) {
        res.status(500).json({
          message: "Failed to update user role",
          error: error.message,
        });
      }
    });
    app.get("/products", async (req, res) => {
      try {
        const { sellerEmail } = req.query;
        let filter = {};
        if (sellerEmail) {
          filter.sellerEmail = sellerEmail;
        }
        const products = await productsCollection.find(filter).toArray();
        res.status(200).json(products);
      } catch (error) {
        res
          .status(500)
          .json({ message: "Failed to fetch products", error: error.message });
      }
    });

    app.patch("/products/reduce-stock", async (req, res) => {
      try {
        const { items } = req.body; // Array of { productId, quantity }

        if (!items || !Array.isArray(items)) {
          return res.status(400).json({ error: "Items array is required" });
        }

        const results = [];

        for (const item of items) {
          const { productId, quantity } = item;

          // Find the product
          const product = await productsCollection.findOne({
            _id: new ObjectId(productId),
          });

          if (!product) {
            results.push({
              productId,
              success: false,
              error: "Product not found",
            });
            continue;
          }

          // Check if enough stock
          if (product.stockCount < quantity) {
            results.push({
              productId,
              success: false,
              error: `Insufficient stock. Available: ${product.stockCount}`,
            });
            continue;
          }

          // Reduce stock
          const newStockCount = product.stockCount - quantity;
          await productsCollection.updateOne(
            { _id: new ObjectId(productId) },
            { $set: { stockCount: newStockCount } }
          );

          results.push({
            productId,
            success: true,
            newStockCount,
          });
        }

        res.json({ results });
      } catch (error) {
        res.status(500).json({ error: error.message });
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

    app.post("/payments", async (req, res) => {
      try {
        const payment = req.body;
        const result = await paymentsCollection.insertOne(payment);
        res.status(201).json(result);
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });

    app.get("/payments", async (req, res) => {
      try {
        const payments = await paymentsCollection
          .find()
          .sort({ createdAt: -1 })
          .toArray();
        res.json(payments);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    app.patch("/payments/:id", async (req, res) => {
      try {
        const paymentId = req.params.id;
        const { status } = req.body;

        if (!status || !["pending", "paid", "cancelled"].includes(status)) {
          return res.status(400).json({
            error: "Invalid status. Must be pending, paid, or cancelled.",
          });
        }

        const result = await paymentsCollection.updateOne(
          { _id: new ObjectId(paymentId) },
          { $set: { status, updatedAt: new Date().toISOString() } }
        );

        if (result.matchedCount === 0) {
          return res.status(404).json({ error: "Payment not found." });
        }

        const updatedPayment = await paymentsCollection.findOne({
          _id: new ObjectId(paymentId),
        });
        res.json(updatedPayment);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    // GET /sales-report?from=YYYY-MM-DD&to=YYYY-MM-DD
    app.get("/sales-report", async (req, res) => {
      try {
        const { from, to } = req.query;
        const match = { status: "paid" };
        if (from || to) {
          match.createdAt = {};
          if (from) match.createdAt.$gte = new Date(from);
          if (to) match.createdAt.$lte = new Date(to);
        }
        // Assume each payment has an items array: [{productId, name, sellerEmail, quantity, price, ...}]
        const payments = await paymentsCollection.find(match).toArray();

        // Flatten all items from all payments, and attach buyer/seller info
        let sales = [];
        for (const payment of payments) {
          const buyer = payment.user;
          const items = payment.items || [];
          for (const item of items) {
            // Optionally, fetch seller info from usersCollection if needed
            sales.push({
              medicineName: item.name,
              sellerEmail: item.sellerEmail,
              buyerEmail: buyer,
              quantity: item.quantity,
              unitPrice: item.price,
              totalPrice: item.price * (item.quantity || 1),
              orderId: payment.orderId,
              paymentId: payment._id,
              date: payment.createdAt,
            });
          }
        }
        res.json(sales);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });
    app.get("/summary", async (req, res) => {
      try {
        const payments = await paymentsCollection.find().toArray();

        const paidTotal = payments
          .filter((p) => p.status === "paid")
          .reduce((sum, p) => sum + Number(p.amount), 0);

        const pendingTotal = payments
          .filter((p) => p.status === "pending")
          .reduce((sum, p) => sum + Number(p.amount), 0);

        const totalRevenue = paidTotal + pendingTotal;

        res.json({
          totalRevenue,
          paidTotal,
          pendingTotal,
        });
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });
    // GET /seller-summary?email=seller@example.com
    app.get("/seller-summary", async (req, res) => {
      try {
        const { email } = req.query;
        if (!email)
          return res.status(400).json({ error: "Seller email required" });

        // Find all payments that have items sold by this seller
        const payments = await paymentsCollection
          .find({
            "items.sellerEmail": email,
          })
          .toArray();

        let paidTotal = 0;
        let pendingTotal = 0;

        payments.forEach((payment) => {
          // Find only items sold by this seller in the payment
          const sellerItems = (payment.items || []).filter(
            (item) => item.sellerEmail === email
          );
          const itemTotal = sellerItems.reduce(
            (sum, item) => sum + Number(item.price) * (item.quantity || 1),
            0
          );
          if (payment.status === "paid") paidTotal += itemTotal;
          else if (payment.status === "pending") pendingTotal += itemTotal;
        });

        const totalRevenue = paidTotal + pendingTotal;

        res.json({
          totalRevenue,
          paidTotal,
          pendingTotal,
        });
      } catch (err) {
        res.status(500).json({ error: err.message });
      }
    });

    app.post("/products", async (req, res) => {
      try {
        const medicine = {
          ...req.body, // Store ALL fields sent from frontend!
          price: Number(req.body.price), // Ensure price is stored as number
          discountPercent: Number(req.body.discountPercent) || 0,
          discountPrice: req.body.discountPrice
            ? Number(req.body.discountPrice)
            : req.body.price && req.body.discountPercent
            ? Number(req.body.price) *
              (1 - Number(req.body.discountPercent) / 100)
            : Number(req.body.price),
          rating: Number(req.body.rating) || 5,
          reviewCount: Number(req.body.reviewCount) || 0,
          inStock: req.body.inStock !== undefined ? req.body.inStock : true,
          createdAt: new Date(),
        };
        // Optionally ensure required fields exist
        const required = [
          "name",
          "genericName",
          "imageUrl",
          "category",
          "company",
          "unit",
          "price",
          "sellerEmail",
        ];
        for (const f of required) {
          if (!medicine[f]) {
            return res.status(400).json({ error: `Missing field: ${f}` });
          }
        }

        const result = await productsCollection.insertOne(medicine);
        res.status(201).json({ _id: result.insertedId, ...medicine });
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
    // PATCH /advertisements/:id/slider
    app.patch("/advertisements/:id/slider", async (req, res) => {
      try {
        const { id } = req.params;
        const { showInSlider } = req.body;
        if (typeof showInSlider !== "boolean") {
          return res
            .status(400)
            .json({ error: "showInSlider must be a boolean." });
        }
        const result = await advertisementsCollection.updateOne(
          { _id: new ObjectId(id) },
          { $set: { showInSlider } }
        );
        if (result.matchedCount === 0) {
          return res.status(404).json({ error: "Advertisement not found." });
        }
        const updatedAd = await advertisementsCollection.findOne({
          _id: new ObjectId(id),
        });
        res.json(updatedAd);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });
    // POST /advertisements
    app.post("/advertisements", async (req, res) => {
      try {
        const {
          title,
          description,
          img,
          showInSlider = false,
          sellerEmail,
        } = req.body;
        if (!title || !description || !img || !sellerEmail) {
          return res.status(400).json({ error: "All fields are required" });
        }
        const newAd = { title, description, img, showInSlider, sellerEmail };
        const result = await advertisementsCollection.insertOne(newAd);
        res.status(201).json({ _id: result.insertedId, ...newAd });
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    // GET all categories with medicine count
    app.get("/categories", async (req, res) => {
      try {
        const categories = await categoryCollection.find().toArray();
        const categoriesWithCount = await Promise.all(
          categories.map(async (category) => {
            const medicineCount = await productsCollection.countDocuments({
              category: category.categoryName,
            });
            return { ...category, medicineCount };
          })
        );
        res.json(categoriesWithCount);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    // POST a new category
    app.post("/categories", async (req, res) => {
      try {
        const { categoryName, categoryImage } = req.body;
        if (!categoryName || !categoryImage) {
          return res
            .status(400)
            .json({ error: "categoryName and categoryImage are required." });
        }
        const newCategory = { categoryName, categoryImage };
        const result = await categoryCollection.insertOne(newCategory);
        res.status(201).json({ _id: result.insertedId, ...newCategory });
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    // PATCH (update) a category
    app.patch("/categories/:id", async (req, res) => {
      try {
        const categoryId = req.params.id;
        const updateFields = req.body;
        const category = await categoryCollection.findOne({
          _id: new ObjectId(categoryId),
        });
        if (!category) {
          return res.status(404).json({ error: "Category not found." });
        }
        // If categoryName is being updated, update products as well
        if (
          updateFields.categoryName &&
          updateFields.categoryName !== category.categoryName
        ) {
          await productsCollection.updateMany(
            { category: category.categoryName },
            { $set: { category: updateFields.categoryName } }
          );
        }
        await categoryCollection.updateOne(
          { _id: new ObjectId(categoryId) },
          { $set: updateFields }
        );
        const updatedCategory = await categoryCollection.findOne({
          _id: new ObjectId(categoryId),
        });
        res.json(updatedCategory);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    // DELETE a category
    app.delete("/categories/:id", async (req, res) => {
      try {
        const categoryId = req.params.id;
        const result = await categoryCollection.deleteOne({
          _id: new ObjectId(categoryId),
        });
        if (result.deletedCount === 0) {
          return res.status(404).json({ error: "Category not found." });
        }
        res.json({ message: "Category deleted successfully." });
      } catch (error) {
        res.status(500).json({ error: error.message });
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
