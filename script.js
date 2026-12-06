import { auth, db } from "./firebase.js";

// Supabase Medical Records Edge Function
const MEDICAL_RECORDS_FUNCTION_URL =
  "https://ezklvymjnkgrolqffzzy.supabase.co/functions/v1/medical-records";

const SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImV6a2x2eW1qbmtncm9scWZmenp5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTY0NTkwODIsImV4cCI6MjExMjAzNTA4Mn0.bddaXWjxjP_ut68Upq6pN3yU_jiXNrpvy6R5X-IwQgk";

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  deleteUser,
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-auth.js";

import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
  collection,
  getDocs,
  query,
  where,
  updateDoc,
} from "https://www.gstatic.com/firebasejs/12.0.0/firebase-firestore.js";

console.log("Firebase connected successfully!");
console.log("Authentication:", auth);
console.log("Firestore:", db);

const loginForm = document.getElementById("loginForm");
const loginPage = document.getElementById("loginPage");
const dashboardPage = document.getElementById("dashboardPage");
const loginMessage = document.getElementById("loginMessage");

const pageTitles = {
  overview: "Overview",
  diet: "My Diet Plan",
  records: "Medical Records",
  findDietitian: "Find a Dietitian",
  recipes: "Recipes",
  consultations: "Consultations",
  analysis: "Analysis",
  report: "Report",
};

// Demo login only. This does not authenticate or authorize users.
// Firebase authentication: Login and Registration

// ==========================================
// FIREBASE AUTHENTICATION: LOGIN & REGISTER
// ==========================================

// 1. Authentication mode
let authMode = "login";

// 2. Get HTML elements
const authSubmitButton = loginForm.querySelector('button[type="submit"]');

const authModeToggle = document.getElementById("authModeToggle");
const roleSelect = document.getElementById("userRole");

// 3. Switch between Login and Registration

authModeToggle.addEventListener("click", function () {
  if (authMode === "login") {
    // Switch to Registration mode
    authMode = "register";

    authSubmitButton.textContent = "Create Account";
    authModeToggle.textContent = "Already have an account? Log in";

    // Allow Patient and Dietitian selection
    roleSelect.disabled = false;

    loginMessage.textContent =
      "Dietitian registration requires an authorized email invitation.";
  } else {
    // Switch back to Login mode
    authMode = "login";

    authSubmitButton.textContent = "Log in to your account";
    authModeToggle.textContent = "Create a new account";

    roleSelect.disabled = false;
    loginMessage.textContent = "";
  }
});

// 4. Open the correct dashboard
function openUserDashboard(role, displayName) {
  loginMessage.textContent = "";
  loginPage.classList.add("hidden");

  if (role === "dietitian") {
    dashboardPage.classList.add("hidden");

    document.getElementById("dietitianDashboard").classList.remove("hidden");

    document.getElementById("dietitianName").textContent = displayName;

    document.getElementById("dietitianWelcome").textContent = displayName;

    showDietitianSection("dtOverview");
    renderDietitianData();
  } else {
    document.getElementById("dietitianDashboard").classList.add("hidden");

    dashboardPage.classList.remove("hidden");

    document.getElementById("patientName").textContent = displayName;

    document.getElementById("welcomeName").textContent = displayName;

    showSection("overview");
  }
}

let authActionInProgress = false;

// 5. Firebase Login and Registration

// 5. Firebase Login and Registration
loginForm.addEventListener("submit", async function (event) {
  event.preventDefault();

  authActionInProgress = true;

  const email = document.getElementById("email").value.trim().toLowerCase();
  const password = document.getElementById("password").value;
  const selectedRole = roleSelect.value;

  loginMessage.textContent = "Please wait...";

  try {
    // ==================================
    // REGISTRATION
    // ==================================

    if (authMode === "register") {
      if (!["patient", "dietitian"].includes(selectedRole)) {
        throw new Error("Please select a valid account role.");
      }

      const credential = await createUserWithEmailAndPassword(
        auth,
        email,
        password,
      );

      const firstName = email.split("@")[0].split(/[._-]/)[0];

      const displayName =
        firstName.charAt(0).toUpperCase() + firstName.slice(1);

      try {
        // Save the selected role in Firestore.
        // Firestore Security Rules authorize Dietitian registration.
        await setDoc(doc(db, "users", credential.user.uid), {
          uid: credential.user.uid,
          email: credential.user.email,
          displayName: displayName,
          role: selectedRole,
          createdAt: serverTimestamp(),
        });
      } catch (profileError) {
        // Remove the newly created Auth account if profile creation fails.
        try {
          await deleteUser(credential.user);
        } catch (cleanupError) {
          console.error("Account cleanup error:", cleanupError);
          await signOut(auth).catch(() => {});
          throw new Error(
            "Profile creation failed, and the Auth account could not be deleted. Please contact the administrator.",
          );
        }

        if (
          selectedRole === "dietitian" &&
          profileError.code === "permission-denied"
        ) {
          throw new Error(
            "This email is not authorized for Dietitian registration. Please contact the administrator.",
          );
        }

        throw profileError;
      }

      openUserDashboard(selectedRole, displayName);

      alert(
        selectedRole === "dietitian"
          ? "Dietitian account created successfully!"
          : "Patient account created successfully!",
      );
    }

    // ==================================
    // EXISTING USER LOGIN
    // ==================================
    else {
      const credential = await signInWithEmailAndPassword(
        auth,
        email,
        password,
      );

      // Refresh Firebase ID token to receive updated custom claims
      const tokenResult = await credential.user.getIdTokenResult(true);

      console.log("Firebase custom claims:", {
        role: tokenResult.claims.role,
      });

      const profileRef = doc(db, "users", credential.user.uid);
      const profileSnapshot = await getDoc(profileRef);

      if (!profileSnapshot.exists()) {
        await signOut(auth);

        throw new Error(
          "User profile not found. Please contact the administrator.",
        );
      }

      const profile = profileSnapshot.data();

      // Verify selected role
      if (profile.role !== selectedRole) {
        await signOut(auth);

        throw new Error(
          "The selected role does not match your registered account.",
        );
      }

      const displayName =
        profile.displayName || credential.user.email.split("@")[0];

      openUserDashboard(profile.role, displayName);
    }
  } catch (error) {
    console.error("Authentication error:", error);

    let message = error.message;

    if (error.code === "auth/email-already-in-use") {
      message = "This email is already registered. Please log in.";
    } else if (error.code === "auth/weak-password") {
      message = "Please use a password with at least 6 characters.";
    } else if (error.code === "auth/invalid-credential") {
      message = "Incorrect email or password.";
    } else if (error.code === "auth/invalid-email") {
      message = "Please enter a valid email address.";
    } else if (error.code === "auth/too-many-requests") {
      message = "Too many attempts. Please try again later.";
    } else if (error.code === "auth/network-request-failed") {
      message = "Network error. Please check your internet connection.";
    } else if (
      error.code === "permission-denied" ||
      error.code === "firestore/permission-denied"
    ) {
      message =
        "Firestore permission denied. Please check your database rules.";
    }

    loginMessage.textContent = message;
  } finally {
    authActionInProgress = false;
  }
});

// ==========================================
// AUTOMATIC LOGIN SESSION RESTORATION
// ==========================================

onAuthStateChanged(auth, async function (user) {
  // Do not interfere with an ongoing login or registration
  if (authActionInProgress) {
    return;
  }

  // If no user is logged in, show Login page
  if (!user) {
    dashboardPage.classList.add("hidden");

    document.getElementById("dietitianDashboard").classList.add("hidden");

    loginPage.classList.remove("hidden");

    return;
  }

  try {
    // Get the user's Firestore profile
    const profileRef = doc(db, "users", user.uid);

    const profileSnapshot = await getDoc(profileRef);

    if (!profileSnapshot.exists()) {
      await signOut(auth);

      loginMessage.textContent =
        "User profile not found. Please contact the administrator.";

      return;
    }

    const profile = profileSnapshot.data();

    // Restore the correct dashboard
    const displayName = profile.displayName || user.email.split("@")[0];

    openUserDashboard(profile.role, displayName);

    console.log("User session restored successfully.");
  } catch (error) {
    console.error("Session restoration error:", error);

    loginMessage.textContent =
      "Unable to restore your session. Please log in again.";

    await signOut(auth);
  }
});

function showSection(sectionName) {
  document.querySelectorAll(".page-section").forEach(function (section) {
    section.classList.add("hidden");
  });

  document.getElementById(sectionName).classList.remove("hidden");

  document
    .querySelectorAll(".nav-link[data-section]")
    .forEach(function (button) {
      button.classList.toggle("active", button.dataset.section === sectionName);
    });

  document.getElementById("pageTitle").textContent =
    pageTitles[sectionName] || "Overview";

  // Load medical records when the patient opens this section
  if (sectionName === "records") {
    loadMedicalRecords();
  }

  if (sectionName === "findDietitian") {
    loadDietitianDirectory();
  }
}

async function loadDietitianDirectory() {
  const container = document.getElementById("dietitianDirectoryList");
  const message = document.getElementById("dietitianDirectoryMessage");
  const user = auth.currentUser;

  if (!container || !message) return;

  if (!user) {
    message.textContent = "Please log in to view dietitians.";
    return;
  }

  container.textContent = "Loading dietitians...";
  message.textContent = "";

  try {
    // First, fetch this Patient's existing connection requests.
    const requestsQuery = query(
      collection(db, "connectionRequests"),
      where("patientId", "==", user.uid),
    );

    const requestsSnapshot = await getDocs(requestsQuery);

    // Store each Dietitian's connection status.
    const requestStatusMap = new Map();

    requestsSnapshot.forEach((requestDoc) => {
      const request = requestDoc.data();
      requestStatusMap.set(request.dietitianId, request.status);
    });

    // Fetch all active Dietitians.
    const directoryQuery = query(
      collection(db, "dietitianDirectory"),
      where("active", "==", true),
    );

    const snapshot = await getDocs(directoryQuery);

    container.replaceChildren();

    if (snapshot.empty) {
      container.textContent = "No dietitians are currently available.";
      return;
    }

    snapshot.forEach((documentSnapshot) => {
      const dietitian = documentSnapshot.data();
      const dietitianId = dietitian.uid || documentSnapshot.id;

      const requestStatus = requestStatusMap.get(dietitianId) || "none";

      const card = document.createElement("div");
      card.className = "panel";

      const name = document.createElement("h3");
      name.textContent = dietitian.displayName || "Dietitian";

      const specialization = document.createElement("p");
      specialization.textContent =
        "Specialization: " + (dietitian.specialization || "Not specified");

      const connectButton = document.createElement("button");
      connectButton.type = "button";

      if (requestStatus === "accepted") {
        connectButton.textContent = "Disconnect";

        connectButton.addEventListener("click", async function () {
          const confirmed = confirm(
            "Are you sure you want to disconnect from this Dietitian?",
          );

          if (!confirmed) return;

          try {
            await updateDoc(
              doc(db, "connectionRequests", `${user.uid}_${dietitianId}`),
              { status: "disconnected" },
            );

            message.textContent = "You have disconnected from this Dietitian.";

            await loadDietitianDirectory();
          } catch (error) {
            console.error("Disconnect error:", error);
            message.textContent = "Unable to disconnect: " + error.message;
          }
        });
      } else if (requestStatus === "pending") {
        connectButton.textContent = "Request Pending";
        connectButton.disabled = true;
      } else if (
        requestStatus === "disconnected" ||
        requestStatus === "rejected"
      ) {
        connectButton.textContent = "Reconnect";

        connectButton.addEventListener("click", async function () {
          connectButton.disabled = true;
          connectButton.textContent = "Sending...";

          try {
            await updateDoc(
              doc(db, "connectionRequests", `${user.uid}_${dietitianId}`),
              {
                status: "pending",
              },
            );

            message.textContent = "Your reconnection request has been sent.";

            await loadDietitianDirectory();
          } catch (error) {
            console.error("Reconnect error:", error);

            connectButton.disabled = false;
            connectButton.textContent = "Reconnect";

            message.textContent = "Unable to reconnect: " + error.message;
          }
        });
      } else {
        connectButton.textContent = "Connect";

        connectButton.addEventListener("click", function () {
          sendConnectionRequest(dietitianId, connectButton);
        });
      }

      card.appendChild(name);
      card.appendChild(specialization);
      card.appendChild(connectButton);

      container.appendChild(card);
    });
  } catch (error) {
    console.error("Dietitian directory error:", error);
    container.textContent = "Unable to load dietitians.";
    message.textContent = error.message;
  }
}

async function sendConnectionRequest(dietitianId, button) {
  const user = auth.currentUser;

  const message = document.getElementById("dietitianDirectoryMessage");

  if (!user) {
    message.textContent = "Please log in first.";
    return;
  }

  button.disabled = true;
  button.textContent = "Sending...";

  try {
    // Get the Patient's profile from Firestore.
    const patientRef = doc(db, "users", user.uid);
    const patientSnapshot = await getDoc(patientRef);

    if (!patientSnapshot.exists()) {
      throw new Error("Patient profile not found.");
    }

    const patientData = patientSnapshot.data();

    const requestId = `${user.uid}_${dietitianId}`;
    const requestRef = doc(db, "connectionRequests", requestId);

    await setDoc(requestRef, {
      patientId: user.uid,
      patientName: patientData.displayName,
      dietitianId: dietitianId,
      status: "pending",
      createdAt: serverTimestamp(),
    });

    button.textContent = "Request Sent";

    message.textContent = "Your connection request has been sent successfully.";
  } catch (error) {
    console.error("Connection request error:", error);

    button.textContent = "Connect";
    button.disabled = false;

    message.textContent = "Unable to send request: " + error.message;
  }
}

async function loadDietitianConnectionRequests() {
  const container = document.getElementById("dtConnectionRequests");
  const message = document.getElementById("dtRequestMessage");
  const user = auth.currentUser;

  if (!container || !message) return;

  if (!user) {
    message.textContent = "Please log in first.";
    return;
  }

  container.textContent = "Loading connection requests...";
  message.textContent = "";

  try {
    const requestsQuery = query(
      collection(db, "connectionRequests"),
      where("dietitianId", "==", user.uid),
    );

    const snapshot = await getDocs(requestsQuery);

    container.replaceChildren();

    if (snapshot.empty) {
      container.textContent = "You have no connection requests yet.";
      return;
    }

    snapshot.forEach(async (documentSnapshot) => {
      const request = documentSnapshot.data();

      const card = document.createElement("div");
      card.className = "panel";

      const patient = document.createElement("p");
      patient.textContent =
        "Patient Name: " + (request.patientName || "Name unavailable");

      const status = document.createElement("p");
      status.textContent = "Status: " + request.status;

      card.appendChild(patient);
      card.appendChild(status);

      if (request.status === "pending") {
        const acceptButton = document.createElement("button");
        acceptButton.textContent = "Accept";

        acceptButton.addEventListener("click", function () {
          updateConnectionRequest(documentSnapshot.id, "accepted");
        });

        const rejectButton = document.createElement("button");
        rejectButton.textContent = "Reject";

        rejectButton.addEventListener("click", function () {
          updateConnectionRequest(documentSnapshot.id, "rejected");
        });

        card.append(acceptButton, rejectButton);
      }

      container.appendChild(card);
    });
  } catch (error) {
    console.error("Connection requests error:", error);
    container.textContent = "Unable to load connection requests.";
    message.textContent = error.message;
  }
}

async function loadConnectedPatients() {
  const select = document.getElementById("dtPatientSelect");
  const recordsSelect = document.getElementById("dtRecordsPatientSelect");
  const profile = document.getElementById("dtPatientProfile");
  const message = document.getElementById("dtPatientsMessage");
  const user = auth.currentUser;

  if (!select || !recordsSelect || !profile || !message) return;

  if (!user) {
    message.textContent = "Please log in first.";
    return;
  }

  select.replaceChildren();
  recordsSelect.replaceChildren();
  profile.replaceChildren();
  message.textContent = "Loading connected patients...";

  try {
    const patientsQuery = query(
      collection(db, "connectionRequests"),
      where("dietitianId", "==", user.uid),
      where("status", "==", "accepted"),
    );

    const snapshot = await getDocs(patientsQuery);

    select.replaceChildren();
    recordsSelect.replaceChildren();

    if (snapshot.empty) {
      select.add(new Option("No connected patients", ""));
      recordsSelect.add(new Option("No connected patients", ""));
      message.textContent = "You have no accepted patient connections yet.";
      return;
    }

    recordsSelect.add(new Option("Select a patient", ""));

    snapshot.forEach((documentSnapshot) => {
      const request = documentSnapshot.data();
      const patientName = request.patientName || "Name unavailable";

      select.add(new Option(patientName, request.patientId));

      recordsSelect.add(new Option(patientName, request.patientId));
    });

    message.textContent = snapshot.size + " connected patient(s) found.";

    renderPatientProfile();
  } catch (error) {
    console.error("Connected patients error:", error);

    select.replaceChildren();
    recordsSelect.replaceChildren();

    select.add(new Option("Unable to load patients", ""));
    recordsSelect.add(new Option("Unable to load patients", ""));

    message.textContent = "Unable to load connected patients: " + error.message;
  }
}

async function updateConnectionRequest(requestId, newStatus) {
  const message = document.getElementById("dtRequestMessage");

  try {
    await updateDoc(doc(db, "connectionRequests", requestId), {
      status: newStatus,
    });

    message.textContent = "Connection request " + newStatus + " successfully.";

    await loadDietitianConnectionRequests();
  } catch (error) {
    console.error("Request update error:", error);
    message.textContent = "Unable to update request: " + error.message;
  }
}

document.querySelectorAll(".nav-link[data-section]").forEach(function (button) {
  button.addEventListener("click", function () {
    showSection(button.dataset.section);
  });
});

// Firebase logout for both dashboards

async function handleLogout() {
  try {
    await signOut(auth);

    document.getElementById("dietitianDashboard").classList.add("hidden");
    dashboardPage.classList.add("hidden");

    loginPage.classList.remove("hidden");
    loginForm.reset();

    roleSelect.disabled = false;
    authMode = "login";

    authSubmitButton.textContent = "Log in to your account";
    authModeToggle.textContent = "Create a new account";

    loginMessage.textContent = "";
  } catch (error) {
    console.error("Logout error:", error);
    alert("Unable to log out. Please try again.");
  }
}

document.getElementById("logoutButton").addEventListener("click", handleLogout);

document
  .getElementById("dietitianLogoutButton")
  .addEventListener("click", handleLogout);

document
  .getElementById("recordFile")
  .addEventListener("change", async function (event) {
    const file = event.target.files[0];
    const message = document.getElementById("fileMessage");

    if (!file) {
      message.textContent = "";
      return;
    }

    const allowedTypes = ["application/pdf", "image/jpeg", "image/png"];

    const maxFileSize = 10 * 1024 * 1024;

    if (!allowedTypes.includes(file.type)) {
      message.textContent = "Only PDF, JPG and PNG files are allowed.";
      event.target.value = "";
      return;
    }

    if (file.size === 0 || file.size > maxFileSize) {
      message.textContent = "File must be between 1 byte and 10 MB.";
      event.target.value = "";
      return;
    }

    const user = auth.currentUser;

    if (!user) {
      message.textContent = "Please log in before uploading a file.";
      return;
    }

    try {
      message.textContent = "Uploading your medical record...";

      const idToken = await user.getIdToken();

      const formData = new FormData();
      formData.append("file", file);

      const response = await fetch(MEDICAL_RECORDS_FUNCTION_URL, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          apikey: SUPABASE_ANON_KEY,
        },
        body: formData,
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "Upload failed.");
      }

      message.textContent = "Upload successful! File: " + result.fileName;

      console.log("Medical record uploaded:", result);
    } catch (error) {
      console.error("Medical record upload error:", error);
      message.textContent = error.message || "Unable to upload medical record.";
    }
  });

/* AyurNutrient: 7-day diet plan generator */

const dietForm = document.getElementById("dietForm");

if (dietForm) {
  const weeklyMeals = [
    {
      day: "Monday",
      breakfast: [
        "Vegetable poha",
        "Vegetable poha",
        "Boiled eggs with toast",
        "Vegetable omelette with toast",
      ],
      lunch: [
        "Dal, roti and mixed vegetables",
        "Chickpea curry, rice and vegetables",
        "Dal, roti and mixed vegetables",
        "Chicken curry, rice and vegetables",
      ],
      snacks: [
        "Apple and a handful of nuts",
        "Apple and roasted chickpeas",
        "Fruit and yogurt",
        "Fruit and yogurt",
      ],
      dinner: [
        "Vegetable khichdi with curd",
        "Vegetable khichdi with plant-based yogurt",
        "Vegetable khichdi with curd",
        "Grilled chicken with vegetables and roti",
      ],
    },
    {
      day: "Tuesday",
      breakfast: [
        "Idli with sambar",
        "Idli with sambar",
        "Idli with sambar and boiled egg",
        "Egg bhurji with whole-wheat toast",
      ],
      lunch: [
        "Rajma, rice and salad",
        "Rajma, rice and salad",
        "Rajma, rice and salad",
        "Fish curry, rice and vegetables",
      ],
      snacks: [
        "Buttermilk and fruit",
        "Unsweetened plant-based drink and fruit",
        "Buttermilk and fruit",
        "Fruit and a handful of nuts",
      ],
      dinner: [
        "Paneer bhurji with roti",
        "Tofu bhurji with roti",
        "Paneer bhurji with roti",
        "Chicken and vegetable stir-fry with rice",
      ],
    },
    {
      day: "Wednesday",
      breakfast: [
        "Vegetable upma",
        "Vegetable upma",
        "Vegetable upma with boiled egg",
        "Egg omelette with whole-wheat toast",
      ],
      lunch: [
        "Chole, roti and cucumber salad",
        "Chole, roti and cucumber salad",
        "Chole, roti and cucumber salad",
        "Chicken curry with roti and salad",
      ],
      snacks: [
        "Roasted chana and orange",
        "Roasted chana and orange",
        "Yogurt and fruit",
        "Yogurt and fruit",
      ],
      dinner: [
        "Moong dal khichdi and vegetables",
        "Moong dal khichdi and vegetables",
        "Moong dal khichdi and vegetables",
        "Grilled fish with rice and vegetables",
      ],
    },
    {
      day: "Thursday",
      breakfast: [
        "Besan chilla with curd",
        "Besan chilla with plant-based yogurt",
        "Besan chilla with curd",
        "Boiled eggs and vegetable toast",
      ],
      lunch: [
        "Vegetable pulao with raita",
        "Vegetable pulao with plant-based yogurt",
        "Vegetable pulao with raita",
        "Chicken pulao with salad",
      ],
      snacks: [
        "Banana and nuts",
        "Banana and nuts",
        "Fruit and yogurt",
        "Fruit and yogurt",
      ],
      dinner: [
        "Palak paneer with roti",
        "Palak tofu with roti",
        "Palak paneer with roti",
        "Egg curry with rice and vegetables",
      ],
    },
    {
      day: "Friday",
      breakfast: [
        "Dosa with sambar",
        "Dosa with sambar",
        "Dosa with sambar and boiled egg",
        "Egg bhurji with roti",
      ],
      lunch: [
        "Dal, rice, bhindi and salad",
        "Dal, rice, bhindi and salad",
        "Dal, rice, bhindi and salad",
        "Fish with rice, bhindi and salad",
      ],
      snacks: [
        "Sprouts chaat",
        "Sprouts chaat",
        "Sprouts chaat and yogurt",
        "Sprouts chaat and yogurt",
      ],
      dinner: [
        "Vegetable and paneer wrap",
        "Vegetable and tofu wrap",
        "Vegetable and paneer wrap",
        "Chicken and vegetable wrap",
      ],
    },
    {
      day: "Saturday",
      breakfast: [
        "Oats with milk and fruit",
        "Oats with plant-based milk and fruit",
        "Oats with milk and fruit",
        "Oats with milk and fruit",
      ],
      lunch: [
        "Vegetable biryani with raita",
        "Vegetable biryani with plant-based yogurt",
        "Vegetable biryani with raita",
        "Chicken biryani with salad",
      ],
      snacks: [
        "Seasonal fruit and nuts",
        "Seasonal fruit and nuts",
        "Yogurt with fruit",
        "Yogurt with fruit",
      ],
      dinner: [
        "Mixed dal, roti and vegetables",
        "Mixed dal, roti and vegetables",
        "Mixed dal, roti and vegetables",
        "Egg curry, roti and vegetables",
      ],
    },
    {
      day: "Sunday",
      breakfast: [
        "Aloo paratha with curd",
        "Aloo paratha with plant-based yogurt",
        "Aloo paratha with curd",
        "Vegetable omelette with toast",
      ],
      lunch: [
        "Vegetable pulao, dal and salad",
        "Vegetable pulao, dal and salad",
        "Vegetable pulao, dal and salad",
        "Chicken curry, rice and salad",
      ],
      snacks: [
        "Roasted makhana and fruit",
        "Roasted makhana and fruit",
        "Roasted makhana and fruit",
        "Roasted makhana and fruit",
      ],
      dinner: [
        "Vegetable soup with roti and paneer",
        "Vegetable soup with roti and tofu",
        "Vegetable soup with roti and paneer",
        "Grilled chicken with soup and roti",
      ],
    },
  ];

  dietForm.addEventListener("submit", function (event) {
    event.preventDefault();

    const age = Number(document.getElementById("patientAge").value);
    const preference = document.getElementById("dietPreference").value;
    const goal = document.getElementById("healthGoal").value;
    const bodyType = document.getElementById("bodyType").value;

    if (!Number.isInteger(age) || age < 18 || age > 100) {
      alert("Please enter an age between 18 and 100 for this demo.");
      return;
    }

    // Each meal has: vegetarian, vegan, eggetarian, non-vegetarian options.
    const optionIndex = {
      vegetarian: 0,
      vegan: 1,
      eggetarian: 2,
      nonvegetarian: 3,
    }[preference];

    const goalLabels = {
      balanced: "Balanced eating",
      weight: "Weight management",
      energy: "Everyday energy",
    };

    const preferenceLabels = {
      vegetarian: "Vegetarian",
      vegan: "Vegan",
      eggetarian: "Eggetarian",
      nonvegetarian: "Non-vegetarian",
    };

    const bodyTypeLabels = {
      "not-selected": "Not selected",
      vata: "Vata",
      pitta: "Pitta",
      kapha: "Kapha",
    };

    const planGrid = document.getElementById("dietPlanGrid");
    planGrid.replaceChildren();

    weeklyMeals.forEach(function (day) {
      const card = document.createElement("article");
      card.className = "meal-day-card";

      const title = document.createElement("h4");
      title.textContent = day.day;
      card.appendChild(title);

      [
        ["Breakfast", day.breakfast[optionIndex]],
        ["Lunch", day.lunch[optionIndex]],
        ["Snacks", day.snacks[optionIndex]],
        ["Dinner", day.dinner[optionIndex]],
      ].forEach(function (meal) {
        const item = document.createElement("div");
        item.className = "meal-item";

        const label = document.createElement("strong");
        label.textContent = meal[0];

        const description = document.createElement("span");
        description.textContent = meal[1];

        item.append(label, description);
        card.appendChild(item);
      });

      planGrid.appendChild(card);
    });

    document.getElementById("dietResultTitle").textContent =
      "Your 7-Day Sample Meal Plan";

    document.getElementById("dietResultDetails").textContent =
      "Age: " +
      age +
      " · Preference: " +
      preferenceLabels[preference] +
      " · Goal: " +
      goalLabels[goal] +
      " · Body type: " +
      bodyTypeLabels[bodyType];

    document.getElementById("dietResults").hidden = false;
    document.getElementById("dietResults").scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  });

  document
    .getElementById("printDietPlan")
    ?.addEventListener("click", function () {
      window.print();
    });

  // Save and restore generated diet plans in this browser.

  const saveDietButton = document.getElementById("saveDietPlan");
  const historyList = document.getElementById("dietHistoryList");
  const historyStorageKey = "ayurnutrient_saved_diet_plans_v1";

  function getSavedDietPlans() {
    try {
      const stored = JSON.parse(
        localStorage.getItem(historyStorageKey) || "[]",
      );

      return Array.isArray(stored) ? stored : [];
    } catch (error) {
      return [];
    }
  }

  function renderDietHistory() {
    const plans = getSavedDietPlans();
    historyList.replaceChildren();

    if (plans.length === 0) {
      const emptyMessage = document.createElement("p");
      emptyMessage.className = "history-description";
      emptyMessage.textContent =
        "No saved plans yet. Generate a plan and click Save Diet Plan.";
      historyList.appendChild(emptyMessage);
      return;
    }

    plans.forEach(function (plan) {
      const card = document.createElement("article");
      card.className = "history-card";

      const information = document.createElement("div");

      const title = document.createElement("h4");
      title.textContent = plan.title;

      const details = document.createElement("p");
      details.textContent = plan.details;

      const date = document.createElement("p");
      date.textContent = "Saved: " + plan.savedAt;

      information.append(title, details, date);

      const openButton = document.createElement("button");
      openButton.type = "button";
      openButton.textContent = "View plan";

      openButton.addEventListener("click", function () {
        document.getElementById("dietResultTitle").textContent = plan.title;
        document.getElementById("dietResultDetails").textContent = plan.details;

        // Restore the generated meal cards saved by this prototype.
        document.getElementById("dietPlanGrid").innerHTML = plan.mealsHtml;
        document.getElementById("dietResults").hidden = false;

        document.getElementById("dietResults").scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      });

      card.append(information, openButton);
      historyList.appendChild(card);
    });
  }

  saveDietButton.addEventListener("click", function () {
    const results = document.getElementById("dietResults");

    if (results.hidden) {
      alert("Please generate a diet plan before saving it.");
      return;
    }

    const plans = getSavedDietPlans();

    const newPlan = {
      id: Date.now(),
      title: document.getElementById("dietResultTitle").textContent,
      details: document.getElementById("dietResultDetails").textContent,
      mealsHtml: document.getElementById("dietPlanGrid").innerHTML,
      savedAt: new Date().toLocaleString(),
    };

    // Keep the newest saved plan first.
    plans.unshift(newPlan);

    try {
      localStorage.setItem(historyStorageKey, JSON.stringify(plans));
      renderDietHistory();
      alert("Diet plan saved successfully!");
    } catch (error) {
      alert(
        "Unable to save the plan. Your browser storage may be full or disabled.",
      );
    }
  });

  // Show saved plans when the page is opened or refreshed.
  renderDietHistory();
}

/* AyurNutrient: Analysis and Patient Report */

const savedPlansKey = "ayurnutrient_saved_diet_plans_v1";

function readSavedPlans() {
  try {
    const plans = JSON.parse(localStorage.getItem(savedPlansKey) || "[]");
    return Array.isArray(plans) ? plans : [];
  } catch (error) {
    return [];
  }
}

function getSelectedLabel(id, labels) {
  const element = document.getElementById(id);

  if (!element || !element.value) {
    return "Not entered";
  }

  return labels[element.value] || "Not entered";
}

function updateAnalysisAndReport() {
  const preferenceLabels = {
    vegetarian: "Vegetarian",
    vegan: "Vegan",
    eggetarian: "Eggetarian",
    nonvegetarian: "Non-vegetarian",
  };

  const goalLabels = {
    balanced: "Balanced eating",
    weight: "Weight management",
    energy: "Everyday energy",
  };

  const bodyTypeLabels = {
    "not-selected": "Not selected",
    vata: "Vata",
    pitta: "Pitta",
    kapha: "Kapha",
  };

  const preference = getSelectedLabel("dietPreference", preferenceLabels);

  const goal = getSelectedLabel("healthGoal", goalLabels);

  const bodyType = getSelectedLabel("bodyType", bodyTypeLabels);

  const patientName =
    document.getElementById("patientName")?.textContent || "Patient";

  // Update the Analysis page.
  const analysisPreference = document.getElementById("analysisPreference");

  const analysisGoal = document.getElementById("analysisGoal");

  const analysisBodyType = document.getElementById("analysisBodyType");

  if (analysisPreference) {
    analysisPreference.textContent = preference;
  }

  if (analysisGoal) {
    analysisGoal.textContent = goal;
  }

  if (analysisBodyType) {
    analysisBodyType.textContent = bodyType;
  }

  // Update the Report page.
  const reportPatientName = document.getElementById("reportPatientName");

  const reportPreference = document.getElementById("reportPreference");

  const reportGoal = document.getElementById("reportGoal");

  const reportBodyType = document.getElementById("reportBodyType");

  const reportDate = document.getElementById("reportDate");

  if (reportPatientName) {
    reportPatientName.textContent = patientName;
  }

  if (reportPreference) {
    reportPreference.textContent = preference;
  }

  if (reportGoal) {
    reportGoal.textContent = goal;
  }

  if (reportBodyType) {
    reportBodyType.textContent = bodyType;
  }

  if (reportDate) {
    reportDate.textContent = new Date().toLocaleDateString();
  }

  // Display saved plans on both pages.
  const plans = readSavedPlans();

  const analysisHistory = document.getElementById("analysisHistory");

  const reportHistory = document.getElementById("reportDietHistory");

  renderPlanSummary(analysisHistory, plans);
  renderPlanSummary(reportHistory, plans);
}

function renderPlanSummary(container, plans) {
  if (!container) return;

  container.replaceChildren();

  if (plans.length === 0) {
    container.textContent =
      "No saved diet plans available yet. Generate and save a plan first.";
    return;
  }

  plans.forEach(function (plan, index) {
    const card = document.createElement("article");
    card.className = "history-card";

    const title = document.createElement("h4");
    title.textContent = plan.title || "Saved diet plan";

    const details = document.createElement("p");
    details.textContent = plan.details || "No plan details available.";

    const savedDate = document.createElement("p");
    savedDate.textContent = "Saved: " + (plan.savedAt || "Unknown date");

    card.append(title, details, savedDate);
    container.appendChild(card);
  });
}

// Refresh the summary whenever the user opens Analysis or Report.
const originalShowSection = showSection;

showSection = function (sectionName) {
  originalShowSection(sectionName);

  if (sectionName === "analysis" || sectionName === "report") {
    updateAnalysisAndReport();
  }
};

// Generate / refresh the report.
document
  .getElementById("generateReport")
  ?.addEventListener("click", function () {
    updateAnalysisAndReport();

    alert("Patient report updated. You can now print or save it as PDF.");
  });

// Print the report using the browser's print dialog.
document.getElementById("printReport")?.addEventListener("click", function () {
  updateAnalysisAndReport();
  window.print();
});

// Populate the pages when the script loads.
updateAnalysisAndReport();

/* AyurNutrient: Dietitian dashboard demo */

const demoPatients = {
  p1: {
    name: "Aarav Sharma",
    age: 28,
    preference: "Vegetarian",
    goal: "Balanced eating",
    bodyType: "Not entered",
    history: "Sample previous diet plan",
  },
  p2: {
    name: "Ananya Patil",
    age: 34,
    preference: "Vegan",
    goal: "Everyday energy",
    bodyType: "Not entered",
    history: "Sample dietary history",
  },
  p3: {
    name: "Rohan Deshmukh",
    age: 41,
    preference: "Eggetarian",
    goal: "Weight management",
    bodyType: "Not entered",
    history: "Sample nutrition intake form",
  },
};

const dtPlanKey = "ayurnutrient_demo_dietitian_plans_v1";
const dtConsultKey = "ayurnutrient_demo_consultations_v1";

function readDtList(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(value) ? value : [];
  } catch (error) {
    return [];
  }
}

function saveDtList(key, items) {
  localStorage.setItem(key, JSON.stringify(items));
}

function showDietitianSection(sectionId) {
  document.querySelectorAll(".dietitian-section").forEach(function (section) {
    section.classList.add("hidden");
  });

  const target = document.getElementById(sectionId);
  if (!target) return;

  target.classList.remove("hidden");

  document.querySelectorAll(".dietitian-nav").forEach(function (button) {
    button.classList.toggle(
      "active",
      button.dataset.dietitianSection === sectionId,
    );
  });

  const titles = {
    dtOverview: "Overview",
    dtPatients: "Patients",
    dtRequests: "Connection Requests",
    dtPlans: "Diet Plans",
    dtConsultations: "Consultations",
    dtRecords: "Medical Records",
    dtReports: "Reports",
  };

  document.getElementById("dietitianPageTitle").textContent =
    titles[sectionId] || "Dietitian Dashboard";

  renderDietitianData();

  if (sectionId === "dtRequests") {
    loadDietitianConnectionRequests();
  }

  if (sectionId === "dtPatients" || sectionId === "dtRecords") {
    loadConnectedPatients();
  }
}

document.querySelectorAll(".dietitian-nav").forEach(function (button) {
  button.addEventListener("click", function () {
    showDietitianSection(button.dataset.dietitianSection);
  });
});

document.querySelectorAll("[data-open-dt]").forEach(function (button) {
  button.addEventListener("click", function () {
    showDietitianSection(button.dataset.openDt);
  });
});

function renderPatientProfile() {
  const select = document.getElementById("dtPatientSelect");
  const profile = document.getElementById("dtPatientProfile");

  if (!select || !profile) return;

  const patientId = select.value;

  profile.replaceChildren();

  if (!patientId) {
    return;
  }

  const selectedOption = select.options[select.selectedIndex];

  const heading = document.createElement("h3");
  heading.textContent = selectedOption.textContent;

  const details = document.createElement("p");
  details.textContent = "Patient ID: " + patientId;

  const status = document.createElement("p");
  status.textContent = "Connection Status: Accepted";

  profile.append(heading, details, status);
}

document
  .getElementById("dtPatientSelect")
  .addEventListener("change", renderPatientProfile);

document
  .getElementById("dtRecordsPatientSelect")
  .addEventListener("change", loadDietitianMedicalRecords);

function renderHistory(containerId, items, emptyMessage) {
  const container = document.getElementById(containerId);
  container.replaceChildren();

  if (!items.length) {
    container.textContent = emptyMessage;
    return;
  }

  items
    .slice()
    .reverse()
    .forEach(function (item) {
      const card = document.createElement("article");
      card.className = "history-card";

      const heading = document.createElement("h4");
      heading.textContent = item.patientName;

      const notes = document.createElement("p");
      notes.textContent = item.notes;

      const date = document.createElement("p");
      date.textContent = "Saved: " + item.date;

      card.append(heading, notes, date);
      container.appendChild(card);
    });
}

document.getElementById("dtSavePlan").addEventListener("click", function () {
  const patientId = document.getElementById("dtPlanPatient").value;
  const notes = document.getElementById("dtPlanNotes").value.trim();

  if (!notes) {
    alert("Please enter plan review notes first.");
    return;
  }

  const plans = readDtList(dtPlanKey);
  plans.push({
    patientId,
    patientName: demoPatients[patientId].name,
    notes,
    date: new Date().toLocaleString(),
  });

  saveDtList(dtPlanKey, plans);
  document.getElementById("dtPlanNotes").value = "";
  renderDietitianData();
  alert("Demo plan review saved in this browser.");
});

document
  .getElementById("dtSaveConsultation")
  .addEventListener("click", function () {
    const patientId = document.getElementById("dtConsultPatient").value;
    const notes = document.getElementById("dtConsultNotes").value.trim();

    if (!notes) {
      alert("Please enter consultation notes first.");
      return;
    }

    const consultations = readDtList(dtConsultKey);
    consultations.push({
      patientId,
      patientName: demoPatients[patientId].name,
      notes,
      date: new Date().toLocaleString(),
    });

    saveDtList(dtConsultKey, consultations);
    document.getElementById("dtConsultNotes").value = "";
    renderDietitianData();
    alert("Demo consultation saved in this browser.");
  });

function renderDietitianData() {
  const patientSelect = document.getElementById("dtPatientSelect");
  if (!patientSelect) return;

  renderPatientProfile();

  const plans = readDtList(dtPlanKey);
  const consultations = readDtList(dtConsultKey);

  renderHistory("dtPlanHistory", plans, "No plan reviews saved yet.");

  renderHistory(
    "dtConsultationHistory",
    consultations,
    "No consultations saved yet.",
  );

  document.getElementById("patientCount").textContent = "Loading...";

  document.getElementById("consultationCount").textContent =
    consultations.length;

  document.getElementById("recordCount").textContent =
    Object.keys(demoPatients).length;

  loadConnectedPatientsCount();
}

async function loadConnectedPatientsCount() {
  const user = auth.currentUser;
  const patientCount = document.getElementById("patientCount");

  if (!user || !patientCount) return;

  try {
    const patientsQuery = query(
      collection(db, "connectionRequests"),
      where("dietitianId", "==", user.uid),
      where("status", "==", "accepted"),
    );

    const snapshot = await getDocs(patientsQuery);

    patientCount.textContent = snapshot.size;
  } catch (error) {
    console.error("Patient count error:", error);
    patientCount.textContent = "—";
  }
}

document
  .getElementById("dtGenerateReport")
  .addEventListener("click", function () {
    const patientId = document.getElementById("dtReportPatient").value;
    const patient = demoPatients[patientId];
    const plans = readDtList(dtPlanKey).filter(
      (item) => item.patientId === patientId,
    );
    const consultations = readDtList(dtConsultKey).filter(
      (item) => item.patientId === patientId,
    );
    const preview = document.getElementById("dtReportPreview");

    preview.replaceChildren();

    function addReportLine(label, value) {
      const paragraph = document.createElement("p");
      const strong = document.createElement("strong");
      strong.textContent = label + ": ";
      paragraph.append(strong, document.createTextNode(value));
      preview.appendChild(paragraph);
    }

    const heading = document.createElement("h3");
    heading.textContent = "AyurNutrient — Demo Patient Report";
    preview.appendChild(heading);

    addReportLine("Patient", patient.name);
    addReportLine("Age", String(patient.age));
    addReportLine("Dietary preference", patient.preference);
    addReportLine("Health goal", patient.goal);
    addReportLine("Available sample history", patient.history);
    addReportLine("Saved plan reviews", String(plans.length));
    addReportLine("Saved consultations", String(consultations.length));
    addReportLine("Report date", new Date().toLocaleDateString());

    const note = document.createElement("p");
    note.textContent =
      "Sample report only. No real medical records or clinical analysis are included.";
    preview.appendChild(note);
  });

document.getElementById("dtPrintReport").addEventListener("click", function () {
  window.print();
});

document
  .getElementById("dietitianLogoutButton")
  .addEventListener("click", function () {
    document.getElementById("dietitianDashboard").classList.add("hidden");
    dashboardPage.classList.add("hidden");
    loginPage.classList.remove("hidden");
    loginForm.reset();
    loginMessage.textContent = "";
  });

renderDietitianData();

// Load medical records for the logged-in patient
async function loadMedicalRecords() {
  const recordsContainer = document.getElementById("medicalRecordsList");

  const message = document.getElementById("recordsMessage");

  const user = auth.currentUser;

  if (!recordsContainer || !message) return;

  if (!user) {
    recordsContainer.innerHTML =
      '<p class="muted">Please log in to view your records.</p>';
    return;
  }

  try {
    recordsContainer.innerHTML =
      '<p class="muted">Loading medical records...</p>';

    message.textContent = "";

    const idToken = await user.getIdToken();

    const response = await fetch(MEDICAL_RECORDS_FUNCTION_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        action: "list",
      }),
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || "Unable to load medical records.");
    }

    if (!result.records || result.records.length === 0) {
      recordsContainer.innerHTML =
        '<p class="muted">No medical records uploaded yet.</p>';
      return;
    }

    recordsContainer.innerHTML = "";

    result.records.forEach((record) => {
      const recordCard = document.createElement("div");
      recordCard.className = "record-item";

      const recordName = document.createElement("strong");
      recordName.textContent = record.fileName;

      const recordDate = document.createElement("p");
      recordDate.className = "muted";
      recordDate.textContent = record.createdAt
        ? new Date(record.createdAt).toLocaleDateString()
        : "Date unavailable";

      const downloadButton = document.createElement("button");
      downloadButton.type = "button";
      downloadButton.textContent = "Download";
      downloadButton.addEventListener("click", () => {
        downloadMedicalRecord(record.path, record.fileName);
      });

      recordCard.appendChild(recordName);
      recordCard.appendChild(recordDate);
      recordCard.appendChild(downloadButton);

      recordsContainer.appendChild(recordCard);
    });
  } catch (error) {
    console.error("Load medical records error:", error);

    recordsContainer.innerHTML =
      '<p class="muted">Unable to load medical records.</p>';

    message.textContent = error.message || "Something went wrong.";
  }
}

// Download a patient's medical record
async function downloadMedicalRecord(filePath, fileName) {
  const user = auth.currentUser;

  if (!user) {
    alert("Please log in before downloading a record.");
    return;
  }

  try {
    const idToken = await user.getIdToken();

    const response = await fetch(MEDICAL_RECORDS_FUNCTION_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        action: "download",
        path: filePath,
      }),
    });

    if (!response.ok) {
      const result = await response.json();
      throw new Error(result.error || "Download failed.");
    }

    const blob = await response.blob();
    const downloadUrl = URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = downloadUrl;
    link.download = fileName;

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(downloadUrl);
  } catch (error) {
    console.error("Medical record download error:", error);
    alert(error.message || "Unable to download medical record.");
  }
}

async function loadDietitianMedicalRecords() {
  const user = auth.currentUser;
  const patientSelect = document.getElementById("dtRecordsPatientSelect");
  const recordsList = document.getElementById("dtMedicalRecordsList");
  const message = document.getElementById("dtRecordsMessage");

  if (!user) {
    message.textContent = "Please log in first.";
    return;
  }

  const patientId = patientSelect.value;

  recordsList.replaceChildren();

  if (!patientId) {
    recordsList.textContent = "Select a patient to view their records.";
    message.textContent = "";
    return;
  }

  message.textContent = "Loading medical records...";
  recordsList.textContent = "Please wait...";

  try {
    const idToken = await user.getIdToken();

    const response = await fetch(MEDICAL_RECORDS_FUNCTION_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${idToken}`,
        apikey: SUPABASE_ANON_KEY,
      },
      body: JSON.stringify({
        action: "list",
        patientId: patientId,
      }),
    });

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error(result.error || "Unable to load medical records.");
    }

    recordsList.replaceChildren();

    if (!result.records || result.records.length === 0) {
      recordsList.textContent =
        "No medical records uploaded by this patient yet.";
      message.textContent = "No records found.";
      return;
    }

    result.records.forEach((record) => {
      const card = document.createElement("div");
      card.className = "record-card";

      const fileName = document.createElement("h3");
      fileName.textContent = record.fileName || "Medical record";

      const uploadDate = document.createElement("p");
      uploadDate.textContent =
        "Uploaded: " + (record.createdAt || "Date unavailable");

      const downloadButton = document.createElement("button");
      downloadButton.type = "button";
      downloadButton.textContent = "Download";
      downloadButton.addEventListener("click", () => {
        downloadMedicalRecord(record.path, record.fileName);
      });

      card.append(fileName, uploadDate, downloadButton);
      recordsList.appendChild(card);
    });

    message.textContent = result.records.length + " medical record(s) found.";
  } catch (error) {
    console.error("Dietitian medical records error:", error);

    recordsList.replaceChildren();
    recordsList.textContent = "Unable to display medical records.";

    message.textContent = "Unable to load medical records: " + error.message;
  }
}
