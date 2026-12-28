import mongoose from "mongoose";
import { connectDb } from "../config/db.js";
import Category from "../models/Category.js";
import ServiceArea from "../models/ServiceArea.js";
import RecyclingCenter from "../models/RecyclingCenter.js";

const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");

const categories = [
  { name: "Plastic Waste", description: "Bottles, containers, packaging, bags and other plastic items sorted for recycling.", examples: ["PET bottles", "Plastic containers", "Polythene bags", "Packaging film"], pricePerKg: 8, image: "/images/categories/plastic.svg" },
  { name: "Paper & Cardboard", description: "Newspapers, cartons, office paper and cardboard collected for paper recycling.", examples: ["Newspapers", "Cardboard boxes", "Office paper", "Magazines"], pricePerKg: 5, image: "/images/categories/paper.svg" },
  { name: "Glass Waste", description: "Glass bottles and jars, crushed and melted into new glass products.", examples: ["Glass bottles", "Jars", "Broken glassware"], pricePerKg: 4, image: "/images/categories/glass.svg" },
  { name: "Metal Waste", description: "Aluminium cans, steel tins and scrap metal for smelting and reuse.", examples: ["Aluminium cans", "Steel tins", "Scrap metal", "Wires"], pricePerKg: 18, image: "/images/categories/metal.svg" },
  { name: "E-Waste", description: "Old phones, chargers, cables and small electronics sent to authorised recyclers.", examples: ["Mobile phones", "Chargers & cables", "Small appliances", "Batteries"], pricePerKg: 25, image: "/images/categories/ewaste.svg" },
  { name: "Organic Waste", description: "Food scraps and garden waste composted into nutrient-rich soil.", examples: ["Food scraps", "Fruit & vegetable peels", "Leaves", "Garden waste"], pricePerKg: 3, image: "/images/categories/organic.svg" },
];

const areas = [
  { name: "Mirpur", city: "Dhaka", description: "Mirpur 1, 2, 6, 10, 11 & 12 doorstep collection." },
  { name: "Uttara", city: "Dhaka", description: "Uttara Sector 3–14 household and business pickup." },
  { name: "Dhanmondi", city: "Dhaka", description: "Dhanmondi residential lanes and commercial blocks." },
  { name: "Farmgate & Tejgaon", city: "Dhaka", description: "Farmgate, Tejgaon industrial and office zones." },
  { name: "Chattogram Port Area", city: "Chattogram", description: "Port area warehouses and nearby neighbourhoods." },
];

const centers = [
  { name: "Dhaka Recycling Hub", address: "Plot 12, Industrial Estate, Tongi", city: "Dhaka", phone: "+880 1700-000001", description: "Plastic, paper and metal sorting and baling facility." },
  { name: "GreenMat E-Waste Centre", address: "House 8, Road 3, Mirpur DOHS", city: "Dhaka", phone: "+880 1700-000002", description: "Authorised e-waste dismantling and material recovery." },
  { name: "Chattogram Glass & Metal Works", address: "Halishahar Industrial Area", city: "Chattogram", phone: "+880 1700-000003", description: "Glass cullet processing and metal smelting partner." },
];

async function main() {
  await connectDb();
  for (const c of categories) {
    await Category.updateOne({ name: c.name }, { $setOnInsert: { ...c, slug: slugify(c.name), isActive: true } }, { upsert: true });
  }
  for (const a of areas) {
    await ServiceArea.updateOne({ name: a.name, city: a.city }, { $setOnInsert: { ...a, isActive: true } }, { upsert: true });
  }
  for (const c of centers) {
    await RecyclingCenter.updateOne({ name: c.name }, { $setOnInsert: { ...c, isActive: true } }, { upsert: true });
  }
  console.log(`Seeded ${categories.length} categories, ${areas.length} areas, ${centers.length} recycling centres (existing records kept).`);
  await mongoose.disconnect();
  process.exit(0);
}

main().catch((e) => {
  console.error(`Seed failed: ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
