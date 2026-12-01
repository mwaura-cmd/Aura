import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-app.js';
import { getFirestore, collection, doc, getDoc, setDoc, updateDoc, runTransaction, getDocs, onSnapshot, query, orderBy, deleteDoc } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js';
import { getAuth, GoogleAuthProvider, onIdTokenChanged, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js';

window.firebaseApp = { initializeApp };
window.firebaseFirestore = { getFirestore, collection, doc, getDoc, setDoc, updateDoc, runTransaction, getDocs, onSnapshot, query, orderBy, deleteDoc };
window.firebaseAuth = { getAuth, GoogleAuthProvider, onIdTokenChanged, signInWithPopup, signOut };
