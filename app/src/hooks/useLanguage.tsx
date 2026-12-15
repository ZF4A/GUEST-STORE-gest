import { createContext, useContext, useState, useCallback, type ReactNode } from "react";

type Lang = "EN" | "FR";

interface LanguageContextType {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: string, params?: Record<string, string>) => string;
}

const translations: Record<string, Record<Lang, string>> = {
  // Navigation
  "Dashboard": { EN: "Dashboard", FR: "Tableau de Bord" },
  "Products": { EN: "Products", FR: "Produits" },
  "Categories": { EN: "Categories", FR: "Catégories" },
  "Employees": { EN: "Employees", FR: "Employés" },
  "Sales": { EN: "Sales", FR: "Ventes" },
  "Stock": { EN: "Stock", FR: "Stock" },
  "Audit Log": { EN: "Audit Log", FR: "Journal d'Activités" },
  "Settings": { EN: "Settings", FR: "Paramètres" },
  "New Sale": { EN: "New Sale", FR: "Nouvelle Vente" },
  "My Sales": { EN: "My Sales", FR: "Mes Ventes" },

  // Actions
  "Add Product": { EN: "Add Product", FR: "Ajouter Produit" },
  "Create Employee": { EN: "Create Employee", FR: "Créer Employé" },
  "Search products...": { EN: "Search products...", FR: "Rechercher des produits..." },
  "Sign In": { EN: "Sign In", FR: "Se Connecter" },
  "Sign Out": { EN: "Sign Out", FR: "Se Déconnecter" },
  "Change Password": { EN: "Change Password", FR: "Changer Mot de Passe" },
  "Current Password": { EN: "Current Password", FR: "Mot de Passe Actuel" },
  "New Password": { EN: "New Password", FR: "Nouveau Mot de Passe" },
  "Confirm Password": { EN: "Confirm Password", FR: "Confirmer Mot de Passe" },
  "Language": { EN: "Language", FR: "Langue" },
  "Sell": { EN: "Sell", FR: "Vendre" },
  "Save": { EN: "Save", FR: "Enregistrer" },
  "Cancel": { EN: "Cancel", FR: "Annuler" },
  "Delete": { EN: "Delete", FR: "Supprimer" },
  "Edit": { EN: "Edit", FR: "Modifier" },
  "Create": { EN: "Create", FR: "Créer" },
  "Update": { EN: "Update", FR: "Mettre à Jour" },
  "Close": { EN: "Close", FR: "Fermer" },

  // KPIs
  "Today's Revenue": { EN: "Today's Revenue", FR: "Revenu du Jour" },
  "Total Sales": { EN: "Sales today", FR: "Ventes du jour" },
  "Low Stock Alerts": { EN: "Low Stock Alerts", FR: "Alertes Stock" },
  "Active Employees": { EN: "Active Employees", FR: "Employés Actifs" },

  // Labels
  "Store": { EN: "Store", FR: "Magasin" },
  "Category": { EN: "Category", FR: "Catégorie" },
  "Price": { EN: "Price", FR: "Prix" },
  "Quantity": { EN: "Quantity", FR: "Quantité" },
  "Total": { EN: "Total", FR: "Total" },
  "Name": { EN: "Name", FR: "Nom" },
  "Email": { EN: "Email", FR: "Email" },
  "Phone": { EN: "Phone", FR: "Téléphone" },
  "Password": { EN: "Password", FR: "Mot de Passe" },
  "Status": { EN: "Status", FR: "Statut" },
  "Actions": { EN: "Actions", FR: "Actions" },
  "Date": { EN: "Date", FR: "Date" },
  "Employee": { EN: "Employee", FR: "Employé" },
  "Employee ID": { EN: "Employee ID", FR: "Matricule" },

  // Messages
  "Sale completed": { EN: "Sale completed", FR: "Vente enregistrée" },
  "Loading": { EN: "Loading...", FR: "Chargement..." },
  "No data": { EN: "No data available", FR: "Aucune donnée disponible" },
  "Error": { EN: "An error occurred", FR: "Une erreur est survenue" },
  "Success": { EN: "Success", FR: "Succès" },

  // Store names
  "Yaoundé": { EN: "Yaoundé", FR: "Yaoundé" },
  "Kribi": { EN: "Kribi", FR: "Kribi" },
  "All Stores": { EN: "All Stores", FR: "Tous les Magasins" },

  // Empty states
  "No products yet": { EN: "No products yet", FR: "Aucun produit encore" },
  "No sales recorded": { EN: "No sales recorded", FR: "Aucune vente enregistrée" },
  "No employees yet": { EN: "No employees yet", FR: "Aucun employé encore" },

  // Login
  "Welcome back": { EN: "Welcome back", FR: "Bienvenue" },
  "Enter credentials": { EN: "Enter your credentials to continue", FR: "Entrez vos identifiants pour continuer" },

  // Revenue chart
  "Revenue Overview": { EN: "Revenue Overview", FR: "Aperçu des Revenus" },
  "Sales by Store": { EN: "Sales by Store", FR: "Ventes par Magasin" },
  "Recent Sales": { EN: "Recent Sales", FR: "Ventes Récentes" },
  "Employee Performance": { EN: "Employee Performance", FR: "Performance des Employés" },

  // Password strength
  "Weak": { EN: "Weak", FR: "Faible" },
  "Medium": { EN: "Medium", FR: "Moyen" },
  "Strong": { EN: "Strong", FR: "Fort" },

  // Stock
  "In Stock": { EN: "In Stock", FR: "En Stock" },
  "Low": { EN: "Low", FR: "Faible" },
  "Out of Stock": { EN: "Out of Stock", FR: "Rupture de Stock" },

  // Cart
  "Cart": { EN: "Cart", FR: "Panier" },
  "Add to cart": { EN: "Add to cart", FR: "Ajouter au panier" },
  "Remove": { EN: "Remove", FR: "Retirer" },
  "Clear cart": { EN: "Clear cart", FR: "Vider le panier" },
  "Subtotal": { EN: "Subtotal", FR: "Sous-total" },

  // ── Category names (DB keys → translations) ──
  "Anklets": { EN: "Anklets", FR: "Bracelets de Cheville" },
  "Bags & Purses": { EN: "Bags & Purses", FR: "Sacs & Sacs à Main" },
  "Belts": { EN: "Belts", FR: "Ceintures" },
  "Body Jewelry": { EN: "Body Jewelry", FR: "Bijoux de Corps" },
  "Bracelets": { EN: "Bracelets", FR: "Bracelets" },
  "Brooches & Pins": { EN: "Brooches & Pins", FR: "Broches & Épingles" },
  "Cufflinks": { EN: "Cufflinks", FR: "Boutons de Manchette" },
  "Earrings": { EN: "Earrings", FR: "Boucles d'Oreilles" },
  "Glasses Frames": { EN: "Glasses Frames", FR: "Montures de Lunettes" },
  "Gloves": { EN: "Gloves", FR: "Gants" },
  "Hair Accessories": { EN: "Hair Accessories", FR: "Accessoires Cheveux" },
  "Hair Clips & Pins": { EN: "Hair Clips & Pins", FR: "Pinces & Épingles à Cheveux" },
  "Hats & Caps": { EN: "Hats & Caps", FR: "Chapeaux & Casquettes" },
  "Headbands & Tiaras": { EN: "Headbands & Tiaras", FR: "Bandeaux & Tiares" },
  "Jewellery Boxes": { EN: "Jewellery Boxes", FR: "Boîtes à Bijoux" },
  "Jewelry Sets": { EN: "Jewelry Sets", FR: "Parures de Bijoux" },
  "Keychains": { EN: "Keychains", FR: "Porte-clés" },
  "Luggage & Travel": { EN: "Luggage & Travel", FR: "Bagages & Voyage" },
  "Necklaces & Pendants": { EN: "Necklaces & Pendants", FR: "Colliers & Pendentifs" },
  "Perfume & Fragrance": { EN: "Perfume & Fragrance", FR: "Parfum & Fragrance" },
  "Phone Cases": { EN: "Phone Cases", FR: "Coques de Téléphone" },
  "Rings": { EN: "Rings", FR: "Bagues" },
  "Scarves & Wraps": { EN: "Scarves & Wraps", FR: "Écharpes & Châles" },
  "Shoe Accessories": { EN: "Shoe Accessories", FR: "Accessoires Chaussures" },
  "Socks & Stockings": { EN: "Socks & Stockings", FR: "Chaussettes & Bas" },
  "Sunglasses": { EN: "Sunglasses", FR: "Lunettes de Soleil" },
  "Sunglasses Cases": { EN: "Sunglasses Cases", FR: "Étuis à Lunettes" },
  "Ties & Bow Ties": { EN: "Ties & Bow Ties", FR: "Cravates & Nœuds Papillon" },
  "Umbrellas": { EN: "Umbrellas", FR: "Parapluies" },
  "Wallets & Card Holders": { EN: "Wallets & Card Holders", FR: "Portefeuilles & Porte-cartes" },
  "Watches": { EN: "Watches", FR: "Montres" },

  // ── New categories ──
  "Shoes & Sneakers": { EN: "Shoes & Sneakers", FR: "Chaussures & Baskets" },
  "Heels & Pumps": { EN: "Heels & Pumps", FR: "Talons & Escarpins" },
  "Boots & Ankle Boots": { EN: "Boots & Ankle Boots", FR: "Bottes & Bottines" },
  "Sandals & Flip-Flops": { EN: "Sandals & Flip-Flops", FR: "Sandales & Tongs" },
  "Bonnets & Beanies": { EN: "Bonnets & Beanies", FR: "Bonnets & Tuques" },
  "Backpacks": { EN: "Backpacks", FR: "Sacs à Dos" },
  "Clutches & Evening Bags": { EN: "Clutches & Evening Bags", FR: "Pochettes & Sacs de Soirée" },
  "Crossbody Bags": { EN: "Crossbody Bags", FR: "Sacs Bandoulière" },
  "Tote Bags": { EN: "Tote Bags", FR: "Cabas & Tote Bags" },
  "Makeup Bags & Pouches": { EN: "Makeup Bags & Pouches", FR: "Trousses à Maquillage" },
  "Hair Extensions & Wigs": { EN: "Hair Extensions & Wigs", FR: "Extensions & Perruques" },
  "Pocket Squares": { EN: "Pocket Squares", FR: "Pochettes de Costume" },
  "Suspenders": { EN: "Suspenders", FR: "Bretelles" },
  "Leg Warmers": { EN: "Leg Warmers", FR: "Jambières" },
  "Sports Accessories": { EN: "Sports Accessories", FR: "Accessoires de Sport" },
  "Baby Accessories": { EN: "Baby Accessories", FR: "Accessoires Bébé" },
  "Swim & Beach Accessories": { EN: "Swim & Beach Accessories", FR: "Accessoires Plage & Bain" },
  "Compact Mirrors": { EN: "Compact Mirrors", FR: "Miroirs de Poche" },
  "Coin Purses": { EN: "Coin Purses", FR: "Porte-Monnaie" },
  "Laptop Bags & Sleeves": { EN: "Laptop Bags & Sleeves", FR: "Sacoches & Housses PC" },
  "Face Masks & Veils": { EN: "Face Masks & Veils", FR: "Masques & Voiles" },
  "Arm Warmers": { EN: "Arm Warmers", FR: "Mitaines & Manchons" },
  "Jewelry Organizers": { EN: "Jewelry Organizers", FR: "Organiseurs à Bijoux" },
  "Shoe Care & Accessories": { EN: "Shoe Care & Accessories", FR: "Entretien & Accessoires Chaussures" },

  // ── Categories page ──
  "Manage categories subtitle": {
    EN: "Manage your accessories categories",
    FR: "Gérez vos catégories d'accessoires",
  },
  "Category name placeholder": {
    EN: "Category name...",
    FR: "Nom de la catégorie...",
  },
  "Search categories...": { EN: "Search categories...", FR: "Rechercher une catégorie..." },
  "No results for": { EN: "No results for", FR: "Aucun résultat pour" },
  "Clear search": { EN: "Clear search", FR: "Effacer la recherche" },
  "No categories yet": {
    EN: "No categories yet",
    FR: "Aucune catégorie",
  },
  "product singular": { EN: "product", FR: "produit" },
  "product plural": { EN: "products", FR: "produits" },
  "Delete confirm": {
    EN: 'Delete "{name}"?',
    FR: 'Supprimer "{name}" ?',
  },

  // ── Products page ──
  "All": { EN: "All", FR: "Toutes" },
  "Edit Product": { EN: "Edit Product", FR: "Modifier le Produit" },
  "New Product": { EN: "New Product", FR: "Nouveau Produit" },
  "Fill in details": {
    EN: "Fill in the details below",
    FR: "Remplissez les informations ci-dessous",
  },
  "Product Image": { EN: "Product Image", FR: "Image du Produit" },
  "Change image": { EN: "Change image", FR: "Changer l'image" },
  "Uploading": { EN: "Uploading...", FR: "Téléchargement..." },
  "Drag drop image": { EN: "Drag & drop an image", FR: "Glissez une image ici" },
  "Or click to browse": { EN: "or click to browse", FR: "ou cliquez pour parcourir" },
  "Accepted formats": { EN: "JPG, PNG, WEBP", FR: "JPG, PNG, WEBP" },
  "Product name placeholder": {
    EN: "Product name...",
    FR: "Nom du produit...",
  },
  "No categories create first": {
    EN: "No categories. Create one first.",
    FR: "Aucune catégorie. Créez-en d'abord.",
  },
  "Initial Stock": { EN: "Initial Stock", FR: "Stock initial" },
  "Click to add product": {
    EN: "Click Add Product to get started",
    FR: "Cliquez sur Ajouter Produit pour commencer",
  },
  "Delete product confirm": {
    EN: 'Delete "{name}"?',
    FR: 'Supprimer "{name}" ?',
  },

  // ── Settings page ──
  "Account Info": { EN: "Account Info", FR: "Informations du Compte" },
  "Account Info subtitle": { EN: "Your account details", FR: "Détails de votre compte" },
  "Change Password subtitle": { EN: "Update your account password", FR: "Modifier votre mot de passe" },
  "Passwords do not match": { EN: "Passwords do not match", FR: "Les mots de passe ne correspondent pas" },
  "Password too short": { EN: "Minimum 8 characters", FR: "Minimum 8 caractères" },
  "Password changed success": { EN: "Password updated successfully", FR: "Mot de passe mis à jour avec succès" },
  "Wrong current password": { EN: "Current password is incorrect", FR: "Mot de passe actuel incorrect" },
  "Role": { EN: "Role", FR: "Rôle" },

  // ── Colors / Variants ──
  "Colors": { EN: "Colors", FR: "Couleurs" },
  "Add Color": { EN: "Add Color", FR: "Ajouter une couleur" },
  "Color name": { EN: "Color name", FR: "Nom de la couleur" },
  "Color name placeholder": { EN: "e.g. Black, Rouge, Navy...", FR: "ex : Noir, Rouge, Marine..." },
  "Yaoundé Stock": { EN: "Yaoundé Qty", FR: "Qté Yaoundé" },
  "Kribi Stock": { EN: "Kribi Qty", FR: "Qté Kribi" },
  "No colors yet": { EN: "No colors added yet", FR: "Aucune couleur ajoutée" },
  "Save Color": { EN: "Save Color", FR: "Enregistrer" },
  "color singular": { EN: "color", FR: "couleur" },
  "color plural": { EN: "colors", FR: "couleurs" },
  "Delete color confirm": { EN: 'Remove color "{name}"?', FR: 'Retirer la couleur "{name}" ?' },
  "Has sales warning": {
    EN: "This product has sales history and cannot be deleted.",
    FR: "Ce produit a un historique de ventes et ne peut pas être supprimé.",
  },
  // ── Selling / stock / admin (v2) ──
  "items": { EN: "items", FR: "articles" },
  "left": { EN: "left", FR: "en stock" },
  "Tap a product to add it": { EN: "Tap a product to add it", FR: "Touchez un article pour l'ajouter" },
  "Confirm sale": { EN: "Confirm sale", FR: "Valider la vente" },
  "Choose a colour": { EN: "Choose a colour", FR: "Choisissez une couleur" },
  "No products found": { EN: "No products found", FR: "Aucun article trouvé" },
  "No store assigned": { EN: "You are not assigned to a shop. Ask the administrator.", FR: "Vous n'êtes affecté à aucun magasin. Contactez l'administrateur." },
  "My revenue today": { EN: "My revenue today", FR: "Mon chiffre du jour" },
  "My sales today": { EN: "My sales today", FR: "Mes ventes du jour" },
  "From": { EN: "From", FR: "Du" },
  "To": { EN: "To", FR: "Au" },
  "All time": { EN: "All time", FR: "Toute la période" },
  "Revenue for period": { EN: "Revenue for period", FR: "Chiffre de la période" },
  "Low Stock": { EN: "Low Stock", FR: "Stock faible" },
  "No stock data": { EN: "No stock data", FR: "Aucune donnée de stock" },
  "Edit colours in Products": { EN: "Edit colours in Products", FR: "Modifier dans Produits" },
  "Search employees...": { EN: "Search employees...", FR: "Rechercher un employé..." },
  "Show inactive": { EN: "Show inactive", FR: "Afficher les inactifs" },
  "Inactive": { EN: "Inactive", FR: "Inactif" },
  "sales": { EN: "sales", FR: "ventes" },
  "Reset password": { EN: "Reset password", FR: "Réinitialiser le mot de passe" },
  "Deactivate": { EN: "Deactivate", FR: "Désactiver" },
  "Reactivate": { EN: "Reactivate", FR: "Réactiver" },
  "Deactivate confirm": { EN: 'Deactivate "{name}"? They will no longer be able to log in.', FR: 'Désactiver "{name}" ? Il ne pourra plus se connecter.' },
  "Reactivate confirm": { EN: 'Reactivate "{name}"?', FR: 'Réactiver "{name}" ?' },
  "Employee created": { EN: "Employee created", FR: "Employé créé" },
  "Rename category": { EN: "Rename category", FR: "Renommer la catégorie" },
  "Image too large": { EN: "Image too large (max 5 MB)", FR: "Image trop lourde (max 5 Mo)" },
  "Units in stock": { EN: "Units in stock", FR: "Unités en stock" },
  "Stock value": { EN: "Stock value (sale price)", FR: "Valeur du stock (prix de vente)" },
  "Best sellers (7 days)": { EN: "Best sellers (7 days)", FR: "Meilleures ventes (7 jours)" },
  "All stock levels are healthy": { EN: "All stock levels are healthy", FR: "Tous les stocks sont bons" },
  "Page not found": { EN: "Page not found", FR: "Page introuvable" },
  "Back to home": { EN: "Back to home", FR: "Retour à l'accueil" },
  "No activity recorded": { EN: "No activity recorded", FR: "Aucune activité" },

  "Has products warning": {
    EN: 'Category "{name}" has {count} product(s). Reassign them before deleting.',
    FR: 'La catégorie "{name}" contient {count} produit(s). Réaffectez-les avant de supprimer.',
  },
  // ── Central inventory ──────────────────────────────────────────────────────
  "Action": { EN: "Action", FR: "Action" },
  "Activate": { EN: "Activate", FR: "Activer" },
  "Add": { EN: "Add", FR: "Ajouter" },
  "Add a variant": { EN: "Add a variant", FR: "Ajouter une variante" },
  "All categories": { EN: "All categories", FR: "Toutes les catégories" },
  "All locations": { EN: "All locations", FR: "Tous les emplacements" },
  "All movements": { EN: "All movements", FR: "Tous les mouvements" },
  "Archive": { EN: "Archive", FR: "Archiver" },
  "Archived": { EN: "Archived", FR: "Archivé" },
  "Archived article": { EN: "This article is archived: it is hidden from shops.", FR: "Cet article est archivé : il n'apparaît plus dans les boutiques." },
  "Arrival": { EN: "Arrival", FR: "Arrivage" },
  "Arrival help": { EN: "Record each supplier delivery here. Units are counted at the chosen location (normally the central warehouse), then sent to the shops with a Transfer.", FR: "Enregistrez ici chaque livraison fournisseur. Les unités entrent à l'emplacement choisi (normalement le dépôt central), puis partent vers les boutiques par un Transfert." },
  "Arrival history": { EN: "Arrival history", FR: "Historique des arrivages" },
  "Arrival recorded": { EN: "Arrival recorded", FR: "Arrivage enregistré" },
  "Arrivals": { EN: "Arrivals", FR: "Arrivages" },
  "Article": { EN: "Article", FR: "Article" },
  "Article information": { EN: "Article information", FR: "Informations de l'article" },
  "Articles": { EN: "Articles", FR: "Articles" },
  "articles": { EN: "articles", FR: "articles" },
  "Auto": { EN: "Auto", FR: "Auto" },
  "Automatic (GS-00001)": { EN: "Automatic (GS-00001)", FR: "Automatique (GS-00001)" },
  "Balance": { EN: "Balance", FR: "Solde" },
  "Barcode": { EN: "Barcode", FR: "Code-barres" },
  "Brand": { EN: "Brand", FR: "Marque" },
  "By": { EN: "By", FR: "Par" },
  "Cancel transfer confirm": { EN: "Cancel transfer {code}? The units go back to the origin.", FR: "Annuler le transfert {code} ? Les unités retournent à l'origine." },
  "Cancelled": { EN: "Cancelled", FR: "Annulé" },
  "Change": { EN: "Change", FR: "Variation" },
  "Choose a variant": { EN: "Choose the colour / size", FR: "Choisissez la couleur / taille" },
  "City": { EN: "City", FR: "Ville" },
  "Click a line to correct its stock after a physical count.": { EN: "Click a line to correct its stock after a physical count.", FR: "Cliquez sur une ligne pour corriger son stock après un inventaire physique." },
  "Clothing sizes": { EN: "Clothing sizes (XS–3XL)", FR: "Tailles vêtements (XS–3XL)" },
  "Colour": { EN: "Colour", FR: "Couleur" },
  "Colours": { EN: "Colours", FR: "Couleurs" },
  "Confirm received": { EN: "Confirm received", FR: "Confirmer la réception" },
  "Confirm reception": { EN: "Confirm that all goods of {code} arrived?", FR: "Confirmer que toute la marchandise de {code} est arrivée ?" },
  "Correction": { EN: "Correction", FR: "Correction" },
  "Counted quantity": { EN: "Counted quantity", FR: "Quantité comptée" },
  "Current": { EN: "current", FR: "actuel" },
  "Custom sizes": { EN: "Custom sizes", FR: "Tailles personnalisées" },
  "Description": { EN: "Description", FR: "Description" },
  "Driver, vehicle, remarks…": { EN: "Driver, vehicle, remarks…", FR: "Chauffeur, véhicule, remarques…" },
  "from": { EN: "from", FR: "dès" },
  "In transit": { EN: "In transit", FR: "En route" },
  "Incoming": { EN: "Incoming", FR: "Entrant" },
  "Invoice number, remarks…": { EN: "Invoice number, remarks…", FR: "N° de facture, remarques…" },
  "lines": { EN: "lines", FR: "lignes" },
  "Location": { EN: "Location", FR: "Emplacement" },
  "Locations": { EN: "Locations", FR: "Emplacements" },
  "Margin": { EN: "Margin", FR: "Marge" },
  "Movements": { EN: "Stock history", FR: "Mouvements" },
  "movements": { EN: "movements", FR: "mouvements" },
  "New arrival": { EN: "New arrival", FR: "Nouvel arrivage" },
  "New article": { EN: "New article", FR: "Nouvel article" },
  "New location": { EN: "New location", FR: "Nouvel emplacement" },
  "New transfer": { EN: "New transfer", FR: "Nouveau transfert" },
  "New variant starts at 0. Add stock with an Arrival.": { EN: "A new variant starts at 0. Add its stock with an Arrival.", FR: "Une nouvelle variante démarre à 0. Ajoutez son stock avec un Arrivage." },
  "No arrivals yet": { EN: "No arrivals yet", FR: "Aucun arrivage" },
  "No colour selected = single colour article": { EN: "No colour selected = single-colour article.", FR: "Aucune couleur choisie = article à couleur unique." },
  "No movements": { EN: "No movements", FR: "Aucun mouvement" },
  "No size": { EN: "No size", FR: "Sans taille" },
  "No transfers": { EN: "No transfers", FR: "Aucun transfert" },
  "None": { EN: "None", FR: "Aucune" },
  "Note": { EN: "Note", FR: "Note" },
  "Other colour (name)": { EN: "Other colour (name)", FR: "Autre couleur (nom)" },
  "Other size": { EN: "Other size", FR: "Autre taille" },
  "Outgoing": { EN: "Outgoing", FR: "Sortant" },
  "Purchase price": { EN: "Purchase price", FR: "Prix d'achat" },
  "Purchase value": { EN: "Purchase value", FR: "Valeur d'achat" },
  "Qty received": { EN: "Qty received", FR: "Qté reçue" },
  "Reason": { EN: "Reason", FR: "Motif" },
  "Reason placeholder": { EN: "e.g. monthly count, damaged item", FR: "ex. inventaire mensuel, article abîmé" },
  "Receive at": { EN: "Receive at", FR: "Réceptionner à" },
  "Receive the stock at": { EN: "Receive the stock at", FR: "Réceptionner le stock à" },
  "Received": { EN: "Received", FR: "Reçu" },
  "Record arrival": { EN: "Record arrival", FR: "Enregistrer l'arrivage" },
  "Reference": { EN: "Reference", FR: "Référence" },
  "Register article": { EN: "Register", FR: "Enregistrer" },
  "Restore": { EN: "Restore", FR: "Restaurer" },
  "Ring sizes": { EN: "Ring sizes", FR: "Tailles bagues" },
  "Sale": { EN: "Sale", FR: "Vente" },
  "Search name, reference, SKU or barcode": { EN: "Search name, reference, SKU or barcode", FR: "Rechercher nom, référence, SKU ou code-barres" },
  "Search or scan a barcode": { EN: "Search or scan a barcode…", FR: "Rechercher ou scanner un code-barres…" },
  "Selling price": { EN: "Selling price", FR: "Prix de vente" },
  "Send transfer": { EN: "Send transfer", FR: "Envoyer le transfert" },
  "Shoe sizes": { EN: "Shoe sizes (35–46)", FR: "Pointures (35–46)" },
  "Shop": { EN: "Shop", FR: "Boutique" },
  "Show archived": { EN: "Show archived", FR: "Voir les archivés" },
  "Size": { EN: "Size", FR: "Taille" },
  "Sizes": { EN: "Sizes", FR: "Tailles" },
  "Specific price": { EN: "Specific price", FR: "Prix spécifique" },
  "Standard": { EN: "Standard", FR: "Standard" },
  "Stock changes: use Arrivals, Transfers or a correction in Stock.": { EN: "To change quantities, use Arrivals, Transfers or a correction in Stock.", FR: "Pour changer les quantités : Arrivages, Transferts ou correction dans Stock." },
  "Stock correction": { EN: "Stock correction", FR: "Correction de stock" },
  "Supplier": { EN: "Supplier", FR: "Fournisseur" },
  "Transfer cancelled": { EN: "Transfer cancelled", FR: "Transfert annulé" },
  "Transfer help": { EN: "Send goods from the warehouse to a shop (or between shops). The units leave the origin now and are added to the destination when the shop confirms reception.", FR: "Envoyez la marchandise du dépôt vers une boutique (ou entre boutiques). Les unités quittent l'origine maintenant et entrent à destination quand la boutique confirme la réception." },
  "Transfer in": { EN: "Transfer in", FR: "Transfert entrant" },
  "Transfer out": { EN: "Transfer out", FR: "Transfert sortant" },
  "Transfer sent": { EN: "Transfer sent", FR: "Transfert envoyé" },
  "Transfers": { EN: "Transfers", FR: "Transferts" },
  "Transfers in transit": { EN: "Transfers in transit", FR: "Transferts en route" },
  "Type": { EN: "Type", FR: "Type" },
  "Unit cost": { EN: "Unit cost", FR: "Coût unitaire" },
  "units": { EN: "units", FR: "unités" },
  "Variant": { EN: "Variant", FR: "Variante" },
  "Variants": { EN: "Variants", FR: "Variantes" },
  "variants": { EN: "variants", FR: "variantes" },
  "Variants and initial stock": { EN: "Variants and initial stock", FR: "Variantes et stock initial" },
  "Warehouse": { EN: "Warehouse", FR: "Dépôt" },
  "STOCK_RECEIPT": { EN: "Arrival", FR: "Arrivage" },
  "TRANSFER_SENT": { EN: "Transfer sent", FR: "Transfert envoyé" },
  "TRANSFER_RECEIVED": { EN: "Transfer received", FR: "Transfert reçu" },
  "TRANSFER_CANCELLED": { EN: "Transfer cancelled", FR: "Transfert annulé" },
  "STORE_CREATED": { EN: "Location created", FR: "Emplacement créé" },
  "STORE_UPDATED": { EN: "Location updated", FR: "Emplacement modifié" },
  // ── Live sales, factures, daily report ─────────────────────────────────────
  "Added": { EN: "Added", FR: "Ajoutée" },
  "All sales": { EN: "All sales", FR: "Toutes les ventes" },
  "All shops": { EN: "All shops", FR: "Toutes les boutiques" },
  "All shops combined": { EN: "All shops combined", FR: "Toutes boutiques confondues" },
  "Apply": { EN: "Apply", FR: "Appliquer" },
  "Articles sold": { EN: "Articles sold", FR: "Articles vendus" },
  "At selling price — what the goods should bring in.": { EN: "At selling price — what the goods should bring in.", FR: "Au prix de vente — ce que la marchandise doit rapporter." },
  "Bag": { EN: "Bag", FR: "Sac" },
  "Cap / hat": { EN: "Cap / hat", FR: "Casquette / chapeau" },
  "Cap / hat sizes": { EN: "Cap / hat sizes", FR: "Tailles casquettes / chapeaux" },
  "Card": { EN: "Card", FR: "Carte" },
  "Cash": { EN: "Cash", FR: "Espèces" },
  "Clothing": { EN: "Clothing", FR: "Vêtement" },
  "Customer": { EN: "Customer", FR: "Client" },
  "Customer (optional)": { EN: "Customer (optional)", FR: "Client (facultatif)" },
  "Daily report": { EN: "Daily report", FR: "Rapport du jour" },
  "Every sale, in order": { EN: "Every sale, in order", FR: "Toutes les ventes, dans l'ordre" },
  "Expected in cash box": { EN: "Expected takings", FR: "Recette attendue" },
  "Goods sent this day": { EN: "Goods sent out this day", FR: "Marchandise sortie ce jour" },
  "Goods value right now": { EN: "Goods value right now", FR: "Valeur de la marchandise maintenant" },
  "Invoice": { EN: "Invoice", FR: "Facture" },
  "Jewellery / small items": { EN: "Jewellery / small items", FR: "Bijoux / petits articles" },
  "Kids shoe sizes": { EN: "Kids shoe sizes (20–34)", FR: "Pointures enfants (20–34)" },
  "Kids shoes": { EN: "Kids shoes", FR: "Chaussures enfants" },
  "Mixed": { EN: "Mixed", FR: "Mixte" },
  "Mobile Money": { EN: "Mobile Money", FR: "Mobile Money" },
  "New sale": { EN: "New sale", FR: "Nouvelle vente" },
  "No sales": { EN: "No sales", FR: "Aucune vente" },
  "No sales yet today": { EN: "No sales yet today", FR: "Aucune vente aujourd'hui pour l'instant" },
  "Other": { EN: "Other", FR: "Autre" },
  "Payment": { EN: "Payment", FR: "Paiement" },
  "Per employee": { EN: "Per employee", FR: "Par employé" },
  "Print": { EN: "Print", FR: "Imprimer" },
  "Print invoice": { EN: "Print invoice", FR: "Imprimer la facture" },
  "Ring": { EN: "Ring", FR: "Bague" },
  "Same quantity for every variant": { EN: "Same quantity for every variant", FR: "Même quantité pour toutes les variantes" },
  "Seller": { EN: "Seller", FR: "Vendeur" },
  "Shoes": { EN: "Shoes", FR: "Chaussures" },
  "Sound": { EN: "Sound", FR: "Son" },
  "Take a photo": { EN: "Take a photo", FR: "Prendre une photo" },
  "Tap the photo on each colour": { EN: "Tap the photo on each colour you have", FR: "Touchez la photo sur chaque couleur disponible" },
  "Thank you for your purchase!": { EN: "Thank you for your purchase!", FR: "Merci pour votre achat !" },
  "Today's sales": { EN: "Today's sales", FR: "Ventes du jour" },
  "What are you registering?": { EN: "What are you registering?", FR: "Que voulez-vous enregistrer ?" },
  "Wrong name? Untick it and type the right one below.": { EN: "Wrong name? Untick it and type the right one below.", FR: "Mauvais nom ? Décochez-la et tapez le bon nom ci-dessous." },
  // ── Install on the phone ───────────────────────────────────────────────────
  "Install the app": { EN: "Install the app", FR: "Installer l'application" },
  "Install subtitle": { EN: "Open it with one tap from your phone", FR: "Ouvrez-la d'un seul clic depuis votre téléphone" },
  "deliveries to confirm": { EN: "delivery(ies) to confirm", FR: "livraison(s) à confirmer" },
  "Confirm": { EN: "Confirm", FR: "Confirmer" },
  "Validate sale": { EN: "Validate the sale", FR: "Valider la vente" },
  "Validate": { EN: "Validate", FR: "Valider" },
  "Your shop has no stock yet": { EN: "Your shop has no stock yet", FR: "Votre boutique n'a pas encore de stock" },
  "No stock help": { EN: "The administrator must send articles to your shop. You then confirm them in Transfers.", FR: "L'administrateur doit envoyer des articles à votre boutique. Vous les confirmez ensuite dans Transferts." },
  "Install now": { EN: "Install", FR: "Installer" },
  "Later": { EN: "Later", FR: "Plus tard" },
  "Install Android 1": { EN: "Open this page in Chrome (not inside WhatsApp or Facebook).", FR: "Ouvrez cette page dans Chrome (pas dans WhatsApp ou Facebook)." },
  "Install Android 2": { EN: "Open the browser menu (the 3 dots ⋮).", FR: "Ouvrez le menu du navigateur (les 3 points ⋮)." },
  "Install Android 3": { EN: "Tap “Install app” or “Add to Home screen”, then confirm.", FR: "Touchez « Installer l'application » ou « Ajouter à l'écran d'accueil », puis confirmez." },
  "Install iOS 1": { EN: "Open this page in Safari and tap the Share button (square with an arrow).", FR: "Ouvrez cette page dans Safari et touchez le bouton Partager (carré avec une flèche)." },
  "Install iOS 2": { EN: "Tap “Add to Home Screen”.", FR: "Touchez « Sur l'écran d'accueil »." },
  "Install iOS 3": { EN: "Tap “Add”. The Guest Store icon appears on your phone.", FR: "Touchez « Ajouter ». L'icône Guest Store apparaît sur votre téléphone." },
};

function detectLang(): Lang {
  const stored = localStorage.getItem("gs_lang");
  if (stored === "EN" || stored === "FR") return stored;
  const preferred = [...(navigator.languages ?? [navigator.language])];
  return preferred.some((l) => l.toLowerCase().startsWith("fr")) ? "FR" : "EN";
}

const LanguageContext = createContext<LanguageContextType>({
  lang: "EN",
  setLang: () => {},
  t: (key: string) => key,
});

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => detectLang());

  const setLang = useCallback((newLang: Lang) => {
    localStorage.setItem("gs_lang", newLang);
    setLangState(newLang);
  }, []);

  const t = useCallback(
    (key: string, params?: Record<string, string>): string => {
      let str = translations[key]?.[lang] ?? key;
      if (params) {
        for (const [k, v] of Object.entries(params)) {
          str = str.replace(`{${k}}`, v);
        }
      }
      return str;
    },
    [lang]
  );

  return (
    <LanguageContext.Provider value={{ lang, setLang, t }}>
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  return useContext(LanguageContext);
}
