import { initializeApp } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

// Paste your Firebase configuration below
const firebaseConfig = {
  apiKey: "AIzaSyAI5DUrL5q1ISzJAEkmhGSMTIoay4AawgE",
  authDomain: "ayurnutrient.firebaseapp.com",
  projectId: "ayurnutrient",
  storageBucket: "ayurnutrient.firebasestorage.app",
  messagingSenderId: "1024170575906",
  appId: "1:1024170575906:web:1f22fd8fc38e6f3324a27b",
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);

// Initialize Authentication and Firestore
export const auth = getAuth(app);
export const db = getFirestore(app);
