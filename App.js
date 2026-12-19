import { StatusBar } from 'expo-status-bar';
import {
  StyleSheet, View, Text, TouchableOpacity, ScrollView,
  ActivityIndicator, Alert,
} from 'react-native';
import { WebView } from 'react-native-webview';
import { useState, useEffect, useRef } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  initConnection,
  endConnection,
  fetchProducts,
  requestPurchase,
  getAvailablePurchases,
  finishTransaction,
  purchaseUpdatedListener,
  purchaseErrorListener,
} from 'expo-iap';

const isCancelled = (err) => /cancel/i.test(String(err?.code ?? ''));

// ─── Config ───────────────────────────────────────────────────────────────────
const TRIAL_MS    = 24 * 60 * 60 * 1000; // 24 heures
const K_LAUNCH    = 'brigoa_first_launch';
const K_PAID      = 'brigoa_paid';
const WEBVIEW_URL = 'https://brigoa-app.pages.dev';
// ID du produit à créer dans App Store Connect (Non-Consumable, 4,99 €)
const PRODUCT_ID  = 'com.brigoa.expertbricolage.premium';

// ─── App ──────────────────────────────────────────────────────────────────────
export default function App() {
  const [screen,     setScreen]     = useState('loading'); // loading | welcome | webview | paywall
  const [purchasing, setPurchasing] = useState(false);
  const purchaseSub = useRef(null);
  const errorSub    = useRef(null);

  useEffect(() => {
    boot();
    return () => {
      purchaseSub.current?.remove();
      errorSub.current?.remove();
      endConnection();
    };
  }, []);

  async function boot() {
    // 1. Connexion IAP
    try {
      await initConnection();
      try { await fetchProducts({ skus: [PRODUCT_ID], type: 'in-app' }); } catch {}

      purchaseSub.current = purchaseUpdatedListener(async (purchase) => {
        if (purchase?.productId === PRODUCT_ID) {
          try {
            await finishTransaction({ purchase, isConsumable: false });
          } catch {}
          await AsyncStorage.setItem(K_PAID, 'true');
          setScreen('webview');
          setPurchasing(false);
        }
      });

      errorSub.current = purchaseErrorListener((err) => {
        setPurchasing(false);
        if (!isCancelled(err)) {
          Alert.alert('Erreur', "L'achat a échoué. Veuillez réessayer.");
        }
      });
    } catch {}

    // 2. Vérifier statut trial / payé
    try {
      const paid = await AsyncStorage.getItem(K_PAID);
      if (paid === 'true') { setScreen('webview'); return; }

      const launch = await AsyncStorage.getItem(K_LAUNCH);
      if (!launch) { setScreen('welcome'); return; }

      const elapsed = Date.now() - parseInt(launch, 10);
      if (elapsed < TRIAL_MS) {
        setScreen('webview');
        setTimeout(() => checkPaidBeforePaywall(), TRIAL_MS - elapsed);
      } else {
        setScreen('paywall');
      }
    } catch {
      setScreen('welcome');
    }
  }

  async function checkPaidBeforePaywall() {
    const paid = await AsyncStorage.getItem(K_PAID).catch(() => null);
    if (paid !== 'true') setScreen('paywall');
  }

  async function startTrial() {
    try { await AsyncStorage.setItem(K_LAUNCH, Date.now().toString()); } catch {}
    setScreen('webview');
    setTimeout(() => checkPaidBeforePaywall(), TRIAL_MS);
  }

  async function handlePurchase() {
    setPurchasing(true);
    try {
      await requestPurchase({
        request: { apple: { sku: PRODUCT_ID }, google: { skus: [PRODUCT_ID] } },
        type: 'in-app',
      });
    } catch (err) {
      setPurchasing(false);
      if (!isCancelled(err)) {
        Alert.alert('Erreur', "L'achat a échoué. Vérifiez votre connexion et réessayez.");
      }
    }
  }

  async function handleRestore() {
    setPurchasing(true);
    try {
      const purchases = await getAvailablePurchases();
      const found = purchases.find(p => p.productId === PRODUCT_ID);
      if (found) {
        await AsyncStorage.setItem(K_PAID, 'true');
        setScreen('webview');
        Alert.alert('Restauration réussie', 'Votre accès premium a été rétabli.');
      } else {
        Alert.alert('Restauration', 'Aucun achat précédent trouvé pour cet Apple ID.');
      }
    } catch {
      Alert.alert('Erreur', 'La restauration a échoué. Vérifiez votre connexion.');
    } finally {
      setPurchasing(false);
    }
  }

  // ─── Screens ────────────────────────────────────────────────────────────────
  if (screen === 'loading') {
    return (
      <View style={[S.container, S.center]}>
        <StatusBar style="light" />
        <ActivityIndicator color={C.orange} size="large" />
      </View>
    );
  }

  if (screen === 'welcome') {
    return <WelcomeScreen onStart={startTrial} />;
  }

  if (screen === 'paywall') {
    return (
      <PaywallScreen
        onPurchase={handlePurchase}
        onRestore={handleRestore}
        loading={purchasing}
      />
    );
  }

  // screen === 'webview'
  return (
    <View style={S.container}>
      <StatusBar style="light" />
      <WebView
        source={{ uri: WEBVIEW_URL }}
        style={S.webview}
        allowsInlineMediaPlayback
        mediaPlaybackRequiresUserAction={false}
        javaScriptEnabled
        domStorageEnabled
        startInLoadingState
        scalesPageToFit
        allowsBackForwardNavigationGestures
        cacheEnabled
      />
    </View>
  );
}

// ─── Welcome Screen ──────────────────────────────────────────────────────────
function WelcomeScreen({ onStart }) {
  const [accepted, setAccepted] = useState(false);

  return (
    <ScrollView style={S.container} contentContainerStyle={S.pageContent}>
      <StatusBar style="light" />
      <Text style={S.bigIcon}>🔧</Text>
      <Text style={S.pageTitle}>BRI GO AI</Text>
      <Text style={S.pageSub}>Expert Bricolage par Intelligence Artificielle</Text>

      <View style={S.card}>
        <Text style={S.cardTitle}>Votre assistant bricolage intelligent</Text>
        <Text style={S.cardText}>
          Posez vos questions de bricolage et obtenez des réponses précises grâce à l'IA.
          Aucun compte requis pour commencer.
        </Text>
        <View style={S.featureList}>
          {[
            '🏠 Conseils personnalisés',
            '📋 Listes de matériaux',
            '🛠 Guide étape par étape',
            '📸 Analyse de vos photos',
          ].map(f => (
            <Text key={f} style={S.feature}>{f}</Text>
          ))}
        </View>
      </View>

      <View style={S.trialBadge}>
        <Text style={S.trialTitle}>✨ Essai gratuit 24h</Text>
        <Text style={S.trialSub}>Accès complet · Aucun compte requis · Sans engagement</Text>
      </View>

      <View style={S.consentBox}>
        <Text style={S.consentTitle}>Données et vie privée</Text>
        <Text style={S.consentText}>
          Lorsque vous posez une question, le texte saisi est envoyé à{' '}
          <Text style={S.bold}>Google Gemini</Text> (Google LLC) pour générer une réponse.{'\n'}
          Aucune donnée personnelle n'est collectée (ni nom, ni email, ni localisation).
        </Text>
        <TouchableOpacity
          style={S.checkboxRow}
          onPress={() => setAccepted(v => !v)}
          activeOpacity={0.7}
        >
          <View style={[S.checkbox, accepted && S.checkboxChecked]}>
            {accepted ? <Text style={S.checkmark}>✓</Text> : null}
          </View>
          <Text style={S.checkboxLabel}>
            J'accepte que mes questions soient traitées par Google Gemini (Google LLC)
          </Text>
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={[S.cta, !accepted && S.ctaDisabled]}
        onPress={accepted ? onStart : undefined}
        disabled={!accepted}
        activeOpacity={0.85}
      >
        <Text style={S.ctaText}>Commencer l'essai gratuit</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

// ─── Paywall Screen ───────────────────────────────────────────────────────────
function PaywallScreen({ onPurchase, onRestore, loading }) {
  return (
    <ScrollView style={S.container} contentContainerStyle={S.pageContent}>
      <StatusBar style="light" />
      <Text style={S.bigIcon}>🔒</Text>
      <Text style={S.pageTitle}>Essai terminé</Text>
      <Text style={S.pageSub}>Passez à l'accès premium pour continuer</Text>

      <View style={[S.card, S.priceCard]}>
        <Text style={S.price}>4,99 €</Text>
        <Text style={S.priceLabel}>Paiement unique · Accès à vie</Text>
        <View style={S.priceDivider} />
        {[
          '✅ Questions illimitées',
          '✅ Analyse de photos',
          '✅ Guides détaillés étape par étape',
          '✅ Mises à jour incluses',
        ].map(f => (
          <Text key={f} style={S.priceFeature}>{f}</Text>
        ))}
      </View>

      <TouchableOpacity
        style={[S.cta, loading && S.ctaDisabled]}
        onPress={onPurchase}
        disabled={loading}
        activeOpacity={0.85}
      >
        {loading
          ? <ActivityIndicator color={C.bg} />
          : <Text style={S.ctaText}>Acheter via l'App Store — 4,99 €</Text>
        }
      </TouchableOpacity>

      <TouchableOpacity style={S.restoreBtn} onPress={onRestore} disabled={loading}>
        <Text style={S.restoreText}>Restaurer un achat précédent</Text>
      </TouchableOpacity>

      <Text style={S.paywallInfo}>
        Le paiement est sécurisé par votre Apple ID.{'\n'}
        Paiement unique sans abonnement.{'\n'}
        Conformément aux règles de l'App Store Apple.
      </Text>
    </ScrollView>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const C = {
  bg:       '#0A0E17',
  card:     '#111C2A',
  orange:   '#E8A020',
  text:     '#FFFFFF',
  textSub:  '#8A9BB0',
  textMute: '#4A5A6A',
  border:   '#1E2A3A',
};

const S = StyleSheet.create({
  container:    { flex: 1, backgroundColor: C.bg },
  center:       { alignItems: 'center', justifyContent: 'center' },
  webview:      { flex: 1 },

  pageContent:  { padding: 24, paddingTop: 60, paddingBottom: 50, alignItems: 'center' },
  bigIcon:      { fontSize: 56, marginBottom: 14 },
  pageTitle:    { fontSize: 30, fontWeight: '700', color: C.text, letterSpacing: 0.5 },
  pageSub:      { fontSize: 14, color: C.textSub, marginTop: 6, marginBottom: 28, textAlign: 'center' },

  card:         { width: '100%', backgroundColor: C.card, borderRadius: 16, padding: 20, marginBottom: 20, borderWidth: 1, borderColor: C.border },
  cardTitle:    { fontSize: 17, fontWeight: '600', color: C.text, marginBottom: 10 },
  cardText:     { fontSize: 14, color: C.textSub, lineHeight: 22, marginBottom: 14 },
  featureList:  { gap: 10 },
  feature:      { fontSize: 14, color: C.textSub },

  trialBadge:   { width: '100%', backgroundColor: 'rgba(232,160,32,0.10)', borderWidth: 1, borderColor: 'rgba(232,160,32,0.3)', borderRadius: 12, padding: 16, alignItems: 'center', marginBottom: 22 },
  trialTitle:   { fontSize: 16, fontWeight: '700', color: C.orange, marginBottom: 4 },
  trialSub:     { fontSize: 12, color: C.textSub, textAlign: 'center' },

  cta:          { width: '100%', backgroundColor: C.orange, borderRadius: 14, paddingVertical: 16, alignItems: 'center', marginBottom: 14 },
  ctaDisabled:  { opacity: 0.5 },
  ctaText:      { fontSize: 16, fontWeight: '700', color: C.bg },

  consentBox:   { width: '100%', marginTop: 8 },
  consentTitle: { fontSize: 13, fontWeight: '600', color: C.textSub, marginBottom: 6 },
  consentText:  { fontSize: 12, color: C.textMute, lineHeight: 18 },
  bold:         { fontWeight: '700', color: C.textSub },

  priceCard:    { alignItems: 'center' },
  price:        { fontSize: 44, fontWeight: '800', color: C.orange },
  priceLabel:   { fontSize: 13, color: C.textSub, marginTop: 4, marginBottom: 16 },
  priceDivider: { width: '100%', height: 1, backgroundColor: C.border, marginBottom: 14 },
  priceFeature: { fontSize: 14, color: C.text, marginBottom: 8, alignSelf: 'flex-start' },

  restoreBtn:   { paddingVertical: 12, marginBottom: 8 },
  restoreText:  { fontSize: 14, color: C.textSub, textDecorationLine: 'underline' },
  paywallInfo:  { fontSize: 11, color: C.textMute, textAlign: 'center', lineHeight: 17, marginTop: 8, paddingHorizontal: 8 },

  checkboxRow:     { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 12 },
  checkbox:        { width: 22, height: 22, borderWidth: 2, borderColor: C.textSub, borderRadius: 4, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  checkboxChecked: { backgroundColor: C.orange, borderColor: C.orange },
  checkmark:       { color: C.bg, fontSize: 13, fontWeight: '700' },
  checkboxLabel:   { flex: 1, fontSize: 12, color: C.textSub, lineHeight: 18 },
});
