import React, { useState, useEffect, useRef } from "react";
import { useCart, CartItem } from "@/lib/cartContext";
import { useAuth } from "@/hooks/use-auth";
import { useApp } from "@/lib/context";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { motion, AnimatePresence } from "framer-motion";
import {
  X, ChevronLeft, MessageCircle, Landmark, Wallet, Upload,
  CheckCircle2, ShoppingBag, LogIn, Eye, EyeOff, AlertTriangle, Clock, User,
} from "lucide-react";

interface CartCheckoutProps {
  onClose: () => void;
}

type GlobalPaymentMethod = {
  id: string;
  name: string;
  type: string;
  accountNumber: string;
  accountName: string;
  instructions: string;
  logo: string;
  isActive: boolean;
  order: number;
};

function getMethodStyle(type: string) {
  const t = (type || "").toLowerCase();
  if (t === "binance") return { color: "#f0b90b", bgClass: "bg-yellow-50" };
  if (t === "paypal") return { color: "#003087", bgClass: "bg-blue-50" };
  if (t === "banrural") return { color: "#00823a", bgClass: "bg-green-50" };
  if (t === "bac") return { color: "#e30613", bgClass: "bg-red-50" };
  if (t === "bi") return { color: "#004a97", bgClass: "bg-blue-50" };
  return { color: "#64748b", bgClass: "bg-slate-50" };
}

export default function CartCheckout({ onClose }: CartCheckoutProps) {
  const { items, totalPrice, clearCart } = useCart();
  const { user, isAuthenticated } = useAuth();
  const { settings, refreshData } = useApp() as any;

  const [step, setStep] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState("whatsapp");
  const [globalPaymentMethods, setGlobalPaymentMethods] = useState<GlobalPaymentMethod[]>([]);
  const [walletBalance, setWalletBalance] = useState(0);

  const [customerName, setCustomerName] = useState(
    user?.firstName ? `${user.firstName} ${user.lastName || ""}`.trim() : ""
  );
  const [customerWhatsapp, setCustomerWhatsapp] = useState("");
  const [customerEmail, setCustomerEmail] = useState("");
  const [customerPassword, setCustomerPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [screenshotUrl, setScreenshotUrl] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [payingWithWallet, setPayingWithWallet] = useState(false);
  const [orderRef] = useState(() => Math.random().toString(36).substring(2, 6).toUpperCase());
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStep, setProcessingStep] = useState(0);
  const [processingIsWallet, setProcessingIsWallet] = useState(false);
  const processingStartRef = useRef<number>(0);

  const startProcessingAnimation = (isWallet: boolean) => {
    const MIN_MS = 7000;
    processingStartRef.current = Date.now();
    setIsProcessing(true);
    setProcessingStep(0);
    setProcessingIsWallet(isWallet);
    const delays = [1300, 2600, 3900, 5200];
    delays.forEach((d, i) => setTimeout(() => setProcessingStep(i + 1), d));
    return (fn: () => void) => {
      const elapsed = Date.now() - processingStartRef.current;
      const remaining = Math.max(0, MIN_MS - elapsed);
      setTimeout(() => { setIsProcessing(false); fn(); }, remaining);
    };
  };

  const whatsappNumber = settings?.whatsappNumber || "50237871216";

  useEffect(() => {
    fetch("/api/recharge-payment-methods/active")
      .then(r => r.ok ? r.json() : [])
      .then((methods: GlobalPaymentMethod[]) => {
        setGlobalPaymentMethods(methods);
        if (methods.length > 0) setPaymentMethod("whatsapp");
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (isAuthenticated) {
      fetch("/api/user/balance", { credentials: "include" })
        .then(r => r.ok ? r.json() : null)
        .then(d => { if (d) setWalletBalance(d.balance); })
        .catch(() => {});
    }
  }, [isAuthenticated]);

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    formData.append("isHero", "false");
    try {
      const res = await fetch("/api/multimedia/upload", { method: "POST", body: formData });
      if (res.ok) {
        const data = await res.json();
        setScreenshotUrl(data.url);
        toast.success("Comprobante subido correctamente");
      }
    } catch { toast.error("Error al subir el comprobante"); }
    finally { setIsUploading(false); }
  };

  const createOrdersForItems = async (method: string, screenshot = "") => {
    const selectedGlobal = globalPaymentMethods.find(m => m.id === method);
    const methodName = selectedGlobal ? selectedGlobal.name : method;

    const promises = items.map(({ product, quantity }) =>
      fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName,
          customerPhone: customerWhatsapp ? `502${customerWhatsapp}` : "",
          productId: product.id,
          productName: `${product.name}${quantity > 1 ? ` x${quantity}` : ""}`,
          price: product.price * quantity,
          paymentMethod: methodName,
          deliveryMethod: "whatsapp",
          deliveryContact: customerWhatsapp ? `502${customerWhatsapp}` : "",
          paymentScreenshot: screenshot,
          customerEmail: customerEmail || "",
          customerPassword: customerPassword || "",
          status: "pending",
          orderRef,
        }),
      }).then(r => r.json())
    );

    const results = await Promise.all(promises);

    if (isAuthenticated) {
      const subPromises = results
        .filter(o => o?.id)
        .map((orderData, i) => {
          const { product, quantity } = items[i];
          return fetch("/api/user/subscriptions", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            credentials: "include",
            body: JSON.stringify({
              productId: product.id,
              productName: product.name,
              productImage: product.image || "",
              price: product.price * quantity,
              status: "pending",
              orderId: orderData.id,
            }),
          }).catch(() => {});
        });
      await Promise.all(subPromises);
    }
  };

  const handleSubmit = async () => {
    if (!customerName || !customerWhatsapp || !screenshotUrl) {
      toast.error("Completa todos los campos y sube el comprobante");
      return;
    }
    setIsSubmitting(true);
    const finishProcessing = startProcessingAnimation(false);
    try {
      await createOrdersForItems(paymentMethod, screenshotUrl);
      finishProcessing(() => { setStep(3); refreshData(); });
    } catch {
      setIsProcessing(false);
      toast.error("Error al procesar el pedido. Intenta de nuevo.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleWalletPurchase = async () => {
    if (!customerName) { toast.error("Ingresa tu nombre"); return; }
    if (walletBalance < totalPrice) { toast.error("Saldo insuficiente"); return; }
    setPayingWithWallet(true);
    const finishProcessing = startProcessingAnimation(true);
    try {
      const promises = items.map(({ product, quantity }) =>
        fetch("/api/orders/wallet", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            customerName,
            customerPhone: customerWhatsapp ? `502${customerWhatsapp}` : "",
            productId: product.id,
            productName: product.name,
            price: product.price * quantity,
            paymentMethod: "saldo",
            deliveryMethod: customerWhatsapp ? "whatsapp" : "perfil",
            deliveryContact: customerWhatsapp ? `502${customerWhatsapp}` : "",
            customerEmail: customerEmail || "",
            customerPassword: customerPassword || "",
            orderRef,
          }),
        }).then(r => r.json())
      );
      await Promise.all(promises);
      finishProcessing(() => { setStep(3); refreshData(); });
    } catch {
      setIsProcessing(false);
      toast.error("Error al procesar pago con saldo");
    } finally {
      setPayingWithWallet(false);
    }
  };

  const handleWhatsApp = () => {
    const itemsList = items
      .map(({ product, quantity }) => `• ${product.name}${quantity > 1 ? ` x${quantity}` : ""} — Q${product.price * quantity}`)
      .join("\n");
    const msg = `Hola! Quiero realizar un pedido:\n\n${itemsList}\n\n*Total: Q${totalPrice}*\n\nQuiero más información para realizar el pago.`;
    window.open(`https://wa.me/${whatsappNumber}?text=${encodeURIComponent(msg)}`, "_blank");
    onClose();
  };

  if (!isAuthenticated) {
    return (
      <Dialog open onOpenChange={onClose}>
        <DialogContent className="max-w-md bg-white rounded-3xl overflow-hidden p-0 border-none shadow-2xl">
          <div className="p-8 text-center space-y-5">
            <div className="w-16 h-16 bg-orange-100 rounded-full flex items-center justify-center mx-auto">
              <LogIn className="w-8 h-8 text-orange-500" />
            </div>
            <h2 className="text-2xl font-black uppercase tracking-tight">Inicia Sesión</h2>
            <p className="text-slate-500 text-sm">Para completar tu compra necesitas iniciar sesión primero.</p>
            <div className="flex flex-col gap-3">
              <a href="/auth">
                <Button className="w-full h-12 rounded-xl font-black uppercase" style={{ background: '#ea580c' }}>
                  <LogIn className="w-4 h-4 mr-2" /> Iniciar Sesión / Registrarse
                </Button>
              </a>
              <Button variant="outline" className="w-full h-10 rounded-xl font-bold" onClick={onClose}>Cancelar</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  const walletWords = [
    { text: "Verificando tu saldo...", sub: "Comprobando fondos disponibles" },
    { text: "Procesando el pago...", sub: "Descontando del saldo" },
    { text: "Entregando tu compra...", sub: "Buscando información del producto" },
    { text: "Activando acceso...", sub: "Configurando tu cuenta" },
    { text: "¡Compra exitosa!", sub: "Preparando tu información" },
  ];
  const orderWords = [
    { text: "Enviando tu pedido...", sub: "Conectando con el servidor" },
    { text: "Verificando información...", sub: "Validando datos del comprobante" },
    { text: "Validando comprobante...", sub: "Revisando el pago" },
    { text: "Notificando al equipo...", sub: "Asignando tu pedido" },
    { text: "¡Pedido recibido!", sub: "Preparando confirmación" },
  ];
  const processingWords = processingIsWallet ? walletWords : orderWords;

  return (
    <Dialog open onOpenChange={() => !isProcessing && onClose()}>
      <DialogContent className="max-w-md bg-white rounded-3xl overflow-hidden p-0 border-none shadow-2xl max-h-[92vh] flex flex-col [&>button.absolute]:hidden">
        {/* PROCESSING SCREEN */}
        {isProcessing && (
          <div className="flex flex-col items-center justify-center min-h-[520px] px-8"
            style={{ background: "linear-gradient(135deg, #0f172a 0%, #1e293b 60%, #0f172a 100%)" }}>
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-64 h-64 rounded-full pointer-events-none"
              style={{ background: "radial-gradient(circle, rgba(234,88,12,0.15) 0%, transparent 70%)" }} />
            <div className="relative w-36 h-36 flex items-center justify-center mb-8">
              {[0, 1, 2].map(i => (
                <motion.div
                  key={i}
                  className="absolute rounded-full border-2"
                  style={{
                    width: 56 + i * 28, height: 56 + i * 28,
                    borderColor: i === 0 ? "#ea580c" : i === 1 ? "rgba(234,88,12,0.4)" : "rgba(234,88,12,0.15)",
                    borderStyle: i === 0 ? "solid" : "dashed",
                  }}
                  animate={{ rotate: i % 2 === 0 ? 360 : -360 }}
                  transition={{ duration: 1.6 + i * 0.7, repeat: Infinity, ease: "linear" }}
                />
              ))}
              <motion.div
                className="relative w-14 h-14 rounded-full flex items-center justify-center"
                style={{ background: "linear-gradient(135deg, #ea580c, #c2410c)" }}
                animate={{ scale: [1, 1.08, 1] }}
                transition={{ duration: 1.2, repeat: Infinity, ease: "easeInOut" }}
              >
                <CheckCircle2 className="w-7 h-7 text-white" />
              </motion.div>
            </div>
            <AnimatePresence mode="wait">
              <motion.div
                key={processingStep}
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -14 }}
                transition={{ duration: 0.4 }}
                className="text-center"
              >
                <p className="text-white text-xl font-black tracking-tight mb-1">
                  {processingWords[processingStep]?.text}
                </p>
                <p className="text-white/40 text-sm font-medium">
                  {processingWords[processingStep]?.sub}
                </p>
              </motion.div>
            </AnimatePresence>
            <div className="flex items-center gap-2 mt-8">
              {processingWords.map((_, i) => (
                <motion.div
                  key={i}
                  className="rounded-full h-2"
                  style={{ background: i <= processingStep ? "#ea580c" : "rgba(255,255,255,0.15)" }}
                  animate={{ width: i === processingStep ? 20 : 8 }}
                  transition={{ duration: 0.3 }}
                />
              ))}
            </div>
          </div>
        )}
        <div className={`overflow-y-auto flex-1 ${isProcessing ? "hidden" : ""}`}>

          {/* PASO 1 — Selección de método de pago */}
          {step === 1 && (
            <div>
              {/* Header */}
              <div className="px-6 pt-7 pb-5 text-white relative overflow-hidden" style={{ background: 'linear-gradient(135deg, #1e293b, #0f172a)' }}>
                <div className="absolute inset-0 opacity-10" style={{ backgroundImage: 'radial-gradient(circle at 80% 20%, #ea580c 0%, transparent 60%)' }} />
                <button onClick={onClose} className="absolute top-4 right-4 p-2 rounded-xl bg-white/10 hover:bg-white/20 transition-colors">
                  <X className="w-4 h-4 text-white" />
                </button>
                <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-white/40 mb-1">Pago del Carrito</p>

                {/* Items resumen */}
                <div className="space-y-1 mb-4">
                  {items.map(({ product, quantity }) => (
                    <div key={product.id} className="flex items-center justify-between">
                      <span className="text-sm text-white/70 truncate mr-2">{product.name}{quantity > 1 ? ` ×${quantity}` : ""}</span>
                      <span className="text-sm font-bold text-white shrink-0">Q{product.price * quantity}</span>
                    </div>
                  ))}
                </div>
                <div className="border-t border-white/20 pt-3 flex items-baseline gap-2">
                  <span className="text-white/50 text-sm font-bold">Total</span>
                  <span className="text-[40px] font-black tracking-tight leading-none">Q{totalPrice}</span>
                </div>
              </div>

              <div className="px-6 py-5">
                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-3">¿Cómo deseas pagar?</p>
                <div className="grid grid-cols-1 gap-2.5">

                  {/* WhatsApp */}
                  <button
                    onClick={() => setPaymentMethod("whatsapp")}
                    className={`flex items-center gap-4 px-4 py-4 rounded-2xl border-2 transition-all text-left ${paymentMethod === "whatsapp" ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-800 hover:border-slate-400"}`}
                  >
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${paymentMethod === "whatsapp" ? "bg-white/20" : "bg-green-50"}`}>
                      <MessageCircle className={`w-5 h-5 ${paymentMethod === "whatsapp" ? "text-white" : "text-green-600"}`} />
                    </div>
                    <div>
                      <p className="font-black text-sm">WhatsApp</p>
                      <p className={`text-xs ${paymentMethod === "whatsapp" ? "text-white/60" : "text-slate-400"}`}>Coordinar pago directo</p>
                    </div>
                    {paymentMethod === "whatsapp" && <div className="ml-auto w-5 h-5 rounded-full bg-white/30 flex items-center justify-center"><div className="w-2.5 h-2.5 rounded-full bg-white" /></div>}
                  </button>

                  {/* Métodos del admin */}
                  {globalPaymentMethods.map((gm) => {
                    const style = getMethodStyle(gm.type);
                    const isSelected = paymentMethod === gm.id;
                    const isBinance = gm.type?.toLowerCase() === "binance";
                    return (
                      <button
                        key={gm.id}
                        onClick={() => setPaymentMethod(gm.id)}
                        className={`flex items-center gap-4 px-4 py-4 rounded-2xl border-2 transition-all text-left ${isSelected ? `text-${isBinance ? "black" : "white"}` : "border-slate-200 bg-white text-slate-800"}`}
                        style={isSelected ? { borderColor: style.color, backgroundColor: style.color } : {}}
                      >
                        <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${isSelected ? (isBinance ? "bg-black/10" : "bg-white/20") : style.bgClass}`}>
                          {gm.logo ? (
                            <img src={gm.logo} alt={gm.name} className="w-6 h-6 object-contain" />
                          ) : (
                            <Landmark className="w-5 h-5" style={{ color: isSelected ? (isBinance ? "#000" : "#fff") : style.color }} />
                          )}
                        </div>
                        <div>
                          <p className="font-black text-sm">{gm.name}</p>
                          <p className={`text-xs ${isSelected ? (isBinance ? "text-black/60" : "text-white/60") : "text-slate-400"}`}>
                            {isBinance ? "Crypto / USDT" : "Transferencia bancaria"}
                          </p>
                        </div>
                        {isSelected && <div className="ml-auto w-5 h-5 rounded-full bg-white/30 flex items-center justify-center"><div className="w-2.5 h-2.5 rounded-full bg-white" /></div>}
                      </button>
                    );
                  })}

                  {/* Saldo wallet */}
                  {walletBalance > 0 && (
                    <button
                      onClick={() => setPaymentMethod("saldo")}
                      className={`flex items-center gap-4 px-4 py-4 rounded-2xl border-2 transition-all text-left ${paymentMethod === "saldo" ? "text-white" : "border-slate-200 bg-white text-slate-800"}`}
                      style={paymentMethod === "saldo" ? { borderColor: '#ea580c', backgroundColor: '#ea580c' } : {}}
                    >
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${paymentMethod === "saldo" ? "bg-white/20" : "bg-orange-50"}`}>
                        <Wallet className={`w-5 h-5 ${paymentMethod === "saldo" ? "text-white" : "text-orange-500"}`} />
                      </div>
                      <div>
                        <p className="font-black text-sm">Saldo PAUDRONIX</p>
                        <p className={`text-xs ${paymentMethod === "saldo" ? "text-white/60" : "text-slate-400"}`}>Disponible: Q{walletBalance}</p>
                      </div>
                      {paymentMethod === "saldo" && <div className="ml-auto w-5 h-5 rounded-full bg-white/30 flex items-center justify-center"><div className="w-2.5 h-2.5 rounded-full bg-white" /></div>}
                    </button>
                  )}
                </div>

                <Button
                  className="w-full mt-5 h-13 rounded-2xl font-black uppercase text-base"
                  style={{ background: '#0f172a' }}
                  onClick={() => {
                    if (paymentMethod === "whatsapp") handleWhatsApp();
                    else setStep(2);
                  }}
                >
                  {paymentMethod === "whatsapp" ? "IR A WHATSAPP" : paymentMethod === "saldo" ? "PAGAR CON SALDO" : `PAGAR Q${totalPrice}`}
                </Button>
              </div>
            </div>
          )}

          {/* PASO 2 — Datos + comprobante (transferencia) */}
          {step === 2 && paymentMethod !== "saldo" && (
            <div>
              {/* Header con instrucciones del método */}
              {(() => {
                const gm = globalPaymentMethods.find(m => m.id === paymentMethod);
                const style = gm ? getMethodStyle(gm.type) : { color: '#ea580c', bgClass: '' };
                return (
                  <div className="px-6 pt-7 pb-5 text-white relative" style={{ background: `linear-gradient(135deg, ${style.color}, ${style.color}cc)` }}>
                    <button onClick={() => setStep(1)} className="absolute top-4 left-4 p-2 rounded-xl bg-white/20 hover:bg-white/30 transition-colors flex items-center gap-1 text-xs font-bold text-white/80">
                      <ChevronLeft className="w-4 h-4" /> Volver
                    </button>
                    <button onClick={onClose} className="absolute top-4 right-4 p-2 rounded-xl bg-white/20 hover:bg-white/30 transition-colors">
                      <X className="w-4 h-4 text-white" />
                    </button>
                    <div className="mt-5">
                      <p className="text-[10px] font-bold uppercase tracking-widest text-white/60 mb-1">Datos de pago</p>
                      <p className="text-3xl font-black">Q{totalPrice}</p>
                      {gm && (
                        <div className="mt-4 bg-white/15 border border-white/20 rounded-2xl overflow-hidden">
                          {/* bank name row */}
                          <div className="px-4 py-3 border-b border-white/10 flex items-center gap-2">
                            <div className="w-7 h-7 rounded-lg bg-white/20 flex items-center justify-center">
                              <Landmark className="w-3.5 h-3.5 text-white" />
                            </div>
                            <p className="font-black text-white text-base uppercase tracking-wide">{gm.name}</p>
                          </div>
                          {/* account name */}
                          {gm.accountName && (
                            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
                              <p className="text-[10px] font-black uppercase tracking-widest text-white/50">Titular</p>
                              <p className="font-black text-white text-lg">{gm.accountName}</p>
                            </div>
                          )}
                          {/* account number */}
                          {gm.accountNumber && (
                            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between gap-2">
                              <p className="text-[10px] font-black uppercase tracking-widest text-white/50">Número</p>
                              <p className="font-black text-white text-xl font-mono tracking-wide">{gm.accountNumber}</p>
                            </div>
                          )}
                          {/* instructions */}
                          {gm.instructions && (
                            <div className="px-4 py-3">
                              <p className="text-xs text-white/70 leading-relaxed">{gm.instructions}</p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="px-6 py-5 space-y-4">
                <div className="space-y-3">
                  <div>
                    <Label className="font-black uppercase text-xs">Tu nombre</Label>
                    <p className="text-[10px] text-slate-400 mb-1 mt-0.5">Nombre que aparece en tu perfil</p>
                    <Input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder="Nombre completo" className="rounded-xl bg-slate-50 font-bold text-slate-900" />
                  </div>
                  <div>
                    <Label className="font-black uppercase text-xs">Tu WhatsApp</Label>
                    <p className="text-[10px] text-slate-400 mb-1 mt-0.5">Te contactamos aquí para confirmar tu pedido</p>
                    <div className="flex items-center gap-2">
                      <span className="bg-slate-100 text-slate-700 font-black text-sm px-4 py-2.5 rounded-xl border border-slate-200">+502</span>
                      <Input value={customerWhatsapp} onChange={e => setCustomerWhatsapp(e.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="1234 5678" className="rounded-xl flex-1" maxLength={8} inputMode="numeric" />
                    </div>
                  </div>

                  <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      <p className="text-[10px] font-black uppercase tracking-wide text-amber-700">Solo para Spotify (opcional)</p>
                    </div>
                    <Input value={customerEmail} onChange={e => setCustomerEmail(e.target.value)} placeholder="Correo de Spotify" className="rounded-xl bg-white" type="email" />
                    <div className="relative">
                      <Input value={customerPassword} onChange={e => setCustomerPassword(e.target.value)} placeholder="Contraseña" className="rounded-xl bg-white pr-10" type={showPassword ? "text" : "password"} />
                      <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400">
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Upload comprobante */}
                  <div>
                    <Label className="font-black uppercase text-xs">Comprobante de pago</Label>
                    <label className={`mt-1 flex flex-col items-center justify-center gap-2 border-2 border-dashed rounded-2xl p-4 cursor-pointer transition-colors ${screenshotUrl ? 'border-green-400 bg-green-50' : 'border-slate-300 hover:border-orange-300 hover:bg-orange-50'}`}>
                      {screenshotUrl ? (
                        <>
                          <img src={screenshotUrl} alt="Comprobante" className="max-h-32 rounded-xl object-contain" />
                          <p className="text-xs font-bold text-green-600">✓ Comprobante subido</p>
                        </>
                      ) : (
                        <>
                          <Upload className={`w-7 h-7 ${isUploading ? 'text-orange-400 animate-pulse' : 'text-slate-400'}`} />
                          <p className="text-xs font-bold text-slate-500">{isUploading ? 'Subiendo...' : 'Toca para subir la captura'}</p>
                        </>
                      )}
                      <input type="file" accept="image/*" className="hidden" onChange={handleFileUpload} disabled={isUploading} />
                    </label>
                  </div>
                </div>

                <Button
                  className="w-full h-12 rounded-2xl font-black uppercase"
                  style={{ background: 'linear-gradient(135deg,#ea580c,#c2410c)' }}
                  disabled={isSubmitting || isUploading || !screenshotUrl || !customerName || !customerWhatsapp}
                  onClick={handleSubmit}
                >
                  {isSubmitting ? "Enviando pedido..." : `CONFIRMAR PEDIDO — Q${totalPrice}`}
                </Button>

                {/* WhatsApp soporte */}
                <a
                  href={`https://wa.me/${whatsappNumber}?text=Hola,%20tuve%20un%20problema%20con%20mi%20pedido%20de%20Q${totalPrice}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-center gap-2 w-full py-3 rounded-2xl border-2 border-green-200 bg-green-50 hover:bg-green-100 transition-colors"
                >
                  <MessageCircle className="w-4 h-4 text-green-600" />
                  <span className="text-xs font-bold text-green-700">¿Problemas con el pago? Contáctanos por WhatsApp</span>
                </a>
              </div>
            </div>
          )}

          {/* PASO 2 — Saldo */}
          {step === 2 && paymentMethod === "saldo" && (
            <div className="p-6 space-y-4">
              <div className="rounded-3xl p-5 text-white shadow-lg" style={{ background: 'linear-gradient(135deg,#ea580c,#c2410c)' }}>
                <p className="text-xs font-bold uppercase tracking-widest opacity-80 mb-1">Pago con Saldo</p>
                <p className="text-2xl font-black">Q{totalPrice}</p>
                <p className="text-xs opacity-70 mt-1">Tu saldo: Q{walletBalance} → Q{walletBalance - totalPrice} después</p>
              </div>
              <div className="space-y-3">
                <div>
                  <Label className="font-black uppercase text-xs">Tu nombre</Label>
                  <Input value={customerName} onChange={e => setCustomerName(e.target.value)} placeholder={user?.firstName || "Tu nombre"} className="rounded-xl bg-slate-50 mt-1" />
                </div>
                <div>
                  <Label className="font-black uppercase text-xs">WhatsApp <span className="text-slate-400 font-normal normal-case">(opcional)</span></Label>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="bg-slate-100 text-slate-700 font-black text-sm px-4 py-2.5 rounded-xl border border-slate-200">+502</span>
                    <Input value={customerWhatsapp} onChange={e => setCustomerWhatsapp(e.target.value.replace(/\D/g, "").slice(0, 8))} placeholder="1234 5678" className="rounded-xl flex-1" maxLength={8} inputMode="numeric" />
                  </div>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1 rounded-xl font-bold" onClick={() => setStep(1)}>
                  <ChevronLeft className="w-4 h-4 mr-1" /> Volver
                </Button>
                <Button
                  className="flex-1 h-12 rounded-xl font-black uppercase"
                  style={{ background: '#ea580c' }}
                  disabled={payingWithWallet || walletBalance < totalPrice || !customerName}
                  onClick={handleWalletPurchase}
                >
                  <Wallet className="w-4 h-4 mr-2" />
                  {payingWithWallet ? "Procesando..." : walletBalance < totalPrice ? "Saldo insuficiente" : "Pagar"}
                </Button>
              </div>
            </div>
          )}

          {/* PASO 3 — Confirmación */}
          {step === 3 && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="relative overflow-hidden">
              {/* Animated background */}
              <div className={`absolute inset-0 pointer-events-none ${processingIsWallet ? "bg-gradient-to-b from-emerald-50 via-white to-white" : "bg-gradient-to-b from-blue-50 via-white to-white"}`} />

              {/* Floating particles */}
              <div className="absolute inset-0 pointer-events-none overflow-hidden">
                {[...Array(12)].map((_, i) => (
                  <motion.div
                    key={i}
                    className={`absolute w-2 h-2 rounded-full opacity-60 ${processingIsWallet ? ["bg-emerald-400","bg-amber-400","bg-orange-300","bg-yellow-400"][i%4] : ["bg-blue-400","bg-indigo-400","bg-purple-300","bg-sky-400"][i%4]}`}
                    initial={{ y: 60, x: `${8 + i * 8}%`, opacity: 0, scale: 0 }}
                    animate={{ y: -20, opacity: [0, 0.8, 0], scale: [0, 1.2, 0.6] }}
                    transition={{ delay: 0.3 + i * 0.1, duration: 1.8, ease: "easeOut" }}
                  />
                ))}
              </div>

              <div className="relative p-7 space-y-5">
                {/* Icon + title */}
                <div className="text-center space-y-4">
                  <div className="relative mx-auto w-28 h-28 flex items-center justify-center">
                    <motion.div
                      className={`absolute inset-0 rounded-full ${processingIsWallet ? "bg-emerald-100" : "bg-blue-100"}`}
                      animate={{ scale: [1, 1.12, 1] }}
                      transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut" }}
                    />
                    <motion.div
                      className={`absolute inset-2 rounded-full ${processingIsWallet ? "bg-emerald-200" : "bg-blue-200"}`}
                      animate={{ scale: [1, 1.08, 1] }}
                      transition={{ duration: 2.5, repeat: Infinity, ease: "easeInOut", delay: 0.15 }}
                    />
                    <motion.div
                      className={`relative w-16 h-16 rounded-full flex items-center justify-center shadow-lg ${processingIsWallet ? "bg-emerald-500" : "bg-blue-500"}`}
                      initial={{ scale: 0, rotate: -30 }}
                      animate={{ scale: 1, rotate: 0 }}
                      transition={{ type: "spring", stiffness: 260, damping: 20, delay: 0.2 }}
                    >
                      <CheckCircle2 className="w-9 h-9 text-white" />
                    </motion.div>
                    {[0,60,120,180,240,300].map((deg, i) => (
                      <motion.div
                        key={deg}
                        className={`absolute w-2 h-2 rounded-full ${processingIsWallet ? "bg-amber-400" : "bg-indigo-400"}`}
                        style={{ transformOrigin: "50% 50%", left: "50%", top: "50%", marginLeft: -4, marginTop: -4 }}
                        initial={{ scale: 0, x: 0, y: 0 }}
                        animate={{ scale: [0, 1.2, 0], x: Math.cos((deg * Math.PI) / 180) * 52, y: Math.sin((deg * Math.PI) / 180) * 52 }}
                        transition={{ delay: 0.5 + i * 0.06, duration: 0.7, ease: "easeOut" }}
                      />
                    ))}
                  </div>

                  <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }}>
                    {processingIsWallet ? (
                      <>
                        <div className="inline-flex items-center gap-2 bg-emerald-100 text-emerald-700 text-xs font-black uppercase tracking-widest px-3 py-1.5 rounded-full mb-3">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Pago con saldo
                        </div>
                        <h2 className="text-3xl font-black text-slate-900 tracking-tight leading-tight">¡Compra exitosa!</h2>
                        <p className="text-slate-600 font-medium mt-2 leading-relaxed">Tu saldo fue descontado. Tu compra quedó registrada y aparecerá en tu perfil muy pronto.</p>
                      </>
                    ) : (
                      <>
                        <div className="inline-flex items-center gap-2 bg-blue-100 text-blue-700 text-xs font-black uppercase tracking-widest px-3 py-1.5 rounded-full mb-3">
                          <Clock className="w-3.5 h-3.5" /> En revisión
                        </div>
                        <h2 className="text-3xl font-black text-slate-900 tracking-tight leading-tight">¡Pedido recibido!</h2>
                        <p className="text-slate-600 font-medium mt-2 leading-relaxed">Tu pedido está siendo revisado. En breve nuestro equipo confirmará y procesará tu entrega.</p>
                      </>
                    )}
                  </motion.div>
                </div>

                {/* Summary card */}
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7 }}
                  className={`rounded-2xl p-4 space-y-1 text-left border ${processingIsWallet ? "bg-emerald-50 border-emerald-100" : "bg-blue-50 border-blue-100"}`}>
                  <p className={`text-[10px] font-black uppercase tracking-widest mb-2 ${processingIsWallet ? "text-emerald-600" : "text-blue-600"}`}>Resumen</p>
                  {items.map(({ product, quantity }) => (
                    <div key={product.id} className="flex justify-between text-sm">
                      <span className="text-slate-600 truncate mr-2">{product.name}{quantity > 1 ? ` ×${quantity}` : ""}</span>
                      <span className="font-bold text-slate-800 shrink-0">Q{(product.price * quantity).toFixed(2)}</span>
                    </div>
                  ))}
                  <div className="border-t border-slate-200 pt-2 mt-2 flex justify-between font-black text-slate-900">
                    <span>Total</span>
                    <span>Q{totalPrice.toFixed(2)}</span>
                  </div>
                </motion.div>

                {/* Buttons */}
                <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.9 }} className="flex flex-col gap-2">
                  <Button
                    className="w-full h-13 rounded-2xl font-black uppercase text-sm shadow-lg"
                    style={{ background: processingIsWallet ? "linear-gradient(135deg,#10b981,#059669)" : "linear-gradient(135deg,#3b82f6,#2563eb)", height: "52px" }}
                    onClick={() => { clearCart(); onClose(); window.location.href = "/perfil"; }}
                  >
                    <User className="w-4 h-4 mr-2" />
                    {processingIsWallet ? "Ver mis compras" : "Ver estado del pedido"}
                  </Button>
                  <Button variant="ghost" className="w-full h-10 rounded-2xl font-bold text-slate-500 hover:bg-slate-100"
                    onClick={() => { clearCart(); onClose(); }}>
                    <ShoppingBag className="w-4 h-4 mr-2" /> Seguir comprando
                  </Button>
                </motion.div>
              </div>
            </motion.div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
