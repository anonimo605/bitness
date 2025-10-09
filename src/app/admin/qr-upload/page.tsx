

"use client";

import { useState, useEffect, ChangeEvent } from 'react';
import Image from 'next/image';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from '@/components/ui/skeleton';
import { db } from '@/lib/firebase';
import { doc, getDoc, setDoc, Timestamp, collection, addDoc, query, orderBy, onSnapshot } from 'firebase/firestore';
import { Button } from '@/components/ui/button';
import { ArrowLeft, User, Calendar, Copy } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/hooks/use-auth';
import type { QrCodeUpdateLog, QrCodeConfig } from '@/lib/types';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import RechargeAmountsForm from '@/components/admin/recharge-amounts-form';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';


const QR_CONFIG_NEQUI_DOC_ID = 'qrCode';
const QR_CONFIG_USDT_BEP20_DOC_ID = 'qrCodeUsdtBep20';
const QR_CONFIG_USDT_TRC20_DOC_ID = 'qrCodeUsdtTrc20';
const DEFAULT_QR_URL = "https://placehold.co/300x300.png";

type Method = 'Nequi' | 'USDT_BEP20' | 'USDT_TRC20';
type ConfigKey = 'nequi' | 'usdt_bep20' | 'usdt_trc20';

const QrUploadPage = () => {
    const [qrConfigs, setQrConfigs] = useState<{ nequi: QrCodeConfig | null, usdt_bep20: QrCodeConfig | null, usdt_trc20: QrCodeConfig | null }>({ nequi: null, usdt_bep20: null, usdt_trc20: null });
    const [newQrDataUrl, setNewQrDataUrl] = useState<string | null>(null);
    const [newUsdtAddress, setNewUsdtAddress] = useState('');
    const [history, setHistory] = useState<QrCodeUpdateLog[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const { toast } = useToast();
    const router = useRouter();
    const { user: adminUser } = useAuth();
    const [activeTab, setActiveTab] = useState<ConfigKey>("nequi");


    useEffect(() => {
        if (adminUser && adminUser.role !== 'superadmin') {
            router.push('/admin');
        }
    }, [adminUser, router]);

    useEffect(() => {
        const fetchQrConfigs = async () => {
            setIsLoading(true);
            try {
                const nequiDocRef = doc(db, 'config', QR_CONFIG_NEQUI_DOC_ID);
                const usdtBep20DocRef = doc(db, 'config', QR_CONFIG_USDT_BEP20_DOC_ID);
                const usdtTrc20DocRef = doc(db, 'config', QR_CONFIG_USDT_TRC20_DOC_ID);
                
                const [nequiDocSnap, usdtBep20DocSnap, usdtTrc20DocSnap] = await Promise.all([
                    getDoc(nequiDocRef),
                    getDoc(usdtBep20DocRef),
                    getDoc(usdtTrc20DocRef),
                ]);

                const nequiConfig = nequiDocSnap.exists() ? nequiDocSnap.data() as QrCodeConfig : null;
                const usdtBep20Config = usdtBep20DocSnap.exists() ? usdtBep20DocSnap.data() as QrCodeConfig : null;
                const usdtTrc20Config = usdtTrc20DocSnap.exists() ? usdtTrc20DocSnap.data() as QrCodeConfig : null;
                
                setQrConfigs({ nequi: nequiConfig, usdt_bep20: usdtBep20Config, usdt_trc20: usdtTrc20Config });

            } catch (error) {
                console.error("Error fetching QR codes:", error);
            } finally {
                setIsLoading(false);
            }
        };

        fetchQrConfigs();

        const historyQuery = query(collection(db, "qrCodeHistory"), orderBy("timestamp", "desc"));
        const unsubscribe = onSnapshot(historyQuery, (snapshot) => {
            const historyData = snapshot.docs.map(doc => {
                const data = doc.data();
                return {
                    id: doc.id,
                    ...data,
                    timestamp: (data.timestamp as Timestamp).toDate(),
                } as QrCodeUpdateLog
            });
            setHistory(historyData);
        });

        return () => unsubscribe();
    }, []);

    const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            toast({
                variant: "destructive",
                title: "Archivo inválido",
                description: "Por favor, selecciona un archivo de imagen.",
            });
            return;
        }

        const reader = new FileReader();
        reader.onloadend = () => {
            const dataUrl = reader.result as string;
            setNewQrDataUrl(dataUrl);
        };
        reader.readAsDataURL(file);
    };
    
    const handleCopy = (text: string | undefined) => {
        if (!text) return;
        navigator.clipboard.writeText(text);
        toast({ title: "Copiado", description: "La dirección ha sido copiada." });
    };

    const handleSave = async (method: Method) => {
        if (!newQrDataUrl || !adminUser) return;
        setIsSaving(true);
        const timestamp = Timestamp.now();

        let docId: string;
        let configKey: ConfigKey;
        let requiresAddress = false;

        switch (method) {
            case 'Nequi':
                docId = QR_CONFIG_NEQUI_DOC_ID;
                configKey = 'nequi';
                break;
            case 'USDT_BEP20':
                docId = QR_CONFIG_USDT_BEP20_DOC_ID;
                configKey = 'usdt_bep20';
                requiresAddress = true;
                break;
            case 'USDT_TRC20':
                docId = QR_CONFIG_USDT_TRC20_DOC_ID;
                configKey = 'usdt_trc20';
                requiresAddress = true;
                break;
        }

        if (requiresAddress && !newUsdtAddress) {
            toast({ variant: "destructive", title: "Error", description: `Por favor, ingresa la dirección de la billetera.` });
            setIsSaving(false);
            return;
        }


        try {
            const updateInfoPayload = {
                userId: adminUser.id,
                phoneNumber: adminUser.phoneNumber,
            };

            const historyLog: QrCodeUpdateLog = {
                id: '', // Firestore will assign an ID
                url: newQrDataUrl,
                updatedBy: updateInfoPayload,
                timestamp: timestamp.toDate(),
                method: method.replace('_', ' '),
                ...(requiresAddress && { address: newUsdtAddress })
            };
            await addDoc(collection(db, 'qrCodeHistory'), historyLog);

            const docRef = doc(db, 'config', docId);
            const updateData: QrCodeConfig = {
                url: newQrDataUrl,
                updatedBy: {
                    ...updateInfoPayload,
                    timestamp: timestamp
                },
                ...(requiresAddress && { address: newUsdtAddress })
            };
            await setDoc(docRef, updateData, { merge: true });

            setQrConfigs(prev => ({
                ...prev,
                [configKey]: updateData
            }));

            setNewQrDataUrl(null);
            if(requiresAddress) setNewUsdtAddress('');

            toast({ title: "Imagen Guardada", description: `El código QR para ${method.replace('_', ' ')} ha sido guardado.` });
        } catch (error) {
            console.error(`Error saving ${method} QR code:`, error);
            toast({ variant: "destructive", title: "Error", description: `No se pudo guardar el nuevo código QR para ${method.replace('_', ' ')}.` });
        } finally {
            setIsSaving(false);
        }
    }
    
    const renderConfigCard = (methodKey: ConfigKey) => {
        const config = qrConfigs[methodKey];
        const lastUpdateInfo = config?.updatedBy ? {
            ...config.updatedBy,
            timestamp: config.updatedBy.timestamp.toDate(),
            address: config.address,
        } : null;
        
        let title: string;
        let method: Method;
        let isUsdt = false;

        switch (methodKey) {
            case 'nequi':
                title = 'Nequi';
                method = 'Nequi';
                break;
            case 'usdt_bep20':
                title = 'USDT (BEP20)';
                method = 'USDT_BEP20';
                isUsdt = true;
                break;
            case 'usdt_trc20':
                title = 'USDT (TRC20)';
                method = 'USDT_TRC20';
                isUsdt = true;
                break;
        }

        return (
             <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start mt-6">
                <div className="space-y-8">
                    <Card>
                        <CardHeader>
                            <CardTitle>Cambiar QR de {title}</CardTitle>
                        </CardHeader>
                        <CardContent className="space-y-6">
                            <div className="space-y-2">
                                <Label htmlFor={`qr-upload-${methodKey}`}>Subir nueva imagen QR</Label>
                                <Input id={`qr-upload-${methodKey}`} type="file" accept="image/*" onChange={handleFileChange} disabled={isSaving} />
                            </div>
                            {isUsdt && (
                                <div className="space-y-2">
                                    <Label htmlFor={`usdt-address-${methodKey}`}>Dirección de Billetera {title}</Label>
                                    <Input id={`usdt-address-${methodKey}`} value={newUsdtAddress} onChange={e => setNewUsdtAddress(e.target.value)} placeholder="T..." disabled={isSaving}/>
                                </div>
                            )}
                            
                            {newQrDataUrl && (
                                <Card className="border-primary">
                                    <CardHeader>
                                        <CardTitle>Vista Previa del Nuevo QR</CardTitle>
                                    </CardHeader>
                                    <CardContent className="flex flex-col items-center gap-4">
                                        <Image
                                            src={newQrDataUrl}
                                            width={250}
                                            height={250}
                                            alt="Vista previa del nuevo código QR"
                                            className="rounded-lg"
                                            data-ai-hint="qr code"
                                        />
                                        <Button onClick={() => handleSave(method)} disabled={isSaving || !adminUser}>
                                            {isSaving ? "Guardando..." : `Guardar QR de ${title}`}
                                        </Button>
                                    </CardContent>
                                </Card>
                            )}
                        </CardContent>
                    </Card>
                </div>
                 <Card>
                    <CardHeader>
                        <CardTitle>QR Actual para {title}</CardTitle>
                    </CardHeader>
                    <CardContent className="flex flex-col items-center justify-center bg-muted/50 rounded-lg p-4">
                        {isLoading ? (
                            <Skeleton className="h-[250px] w-[250px]" />
                        ) : (
                            <Image
                                src={config?.url || DEFAULT_QR_URL}
                                width={250}
                                height={250}
                                alt="Vista previa del código QR actual"
                                className="rounded-lg"
                                data-ai-hint="qr code"
                                key={config?.url}
                            />
                        )}
                        {lastUpdateInfo && (
                             <div className="mt-4 text-sm text-muted-foreground border-t w-full pt-4 space-y-2">
                                 <h5 className="font-semibold text-center text-foreground">Última Actualización</h5>
                                 {isUsdt && lastUpdateInfo.address && (
                                     <div className="flex items-center gap-2 font-mono text-xs break-all">
                                         <span>{lastUpdateInfo.address}</span>
                                          <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => handleCopy(lastUpdateInfo.address)}><Copy className="h-3 w-3" /></Button>
                                     </div>
                                 )}
                                 <div className="flex items-center gap-2">
                                     <User className="h-4 w-4" />
                                     <span>Admin: {lastUpdateInfo.phoneNumber}</span>
                                 </div>
                                 <div className="flex items-center gap-2">
                                     <Calendar className="h-4 w-4" />
                                     <span>Fecha: {lastUpdateInfo.timestamp.toLocaleString('es-CO')}</span>
                                 </div>
                             </div>
                        )}
                    </CardContent>
                </Card>
            </div>
        )
    }

    return (
        <main className="flex min-h-screen flex-col items-center bg-background p-4 pt-12">
            <div className="w-full max-w-6xl space-y-8">
                <div className="flex justify-between items-center">
                    <CardTitle>Configuración de Recargas</CardTitle>
                    <Button variant="outline" onClick={() => router.push('/admin')}>
                        <ArrowLeft className="mr-2 h-4 w-4" />
                        Volver
                    </Button>
                </div>
                
                <RechargeAmountsForm />

                <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as ConfigKey)} className="w-full">
                    <TabsList className="grid w-full grid-cols-3">
                        <TabsTrigger value="nequi">Nequi</TabsTrigger>
                        <TabsTrigger value="usdt_bep20">USDT (BEP20)</TabsTrigger>
                        <TabsTrigger value="usdt_trc20">USDT (TRC20)</TabsTrigger>
                    </TabsList>
                    <TabsContent value="nequi">
                        {renderConfigCard('nequi')}
                    </TabsContent>
                    <TabsContent value="usdt_bep20">
                        {renderConfigCard('usdt_bep20')}
                    </TabsContent>
                     <TabsContent value="usdt_trc20">
                        {renderConfigCard('usdt_trc20')}
                    </TabsContent>
                </Tabs>

                <Card className="lg:col-span-2">
                    <CardHeader>
                        <CardTitle>Historial de Cambios de QR</CardTitle>
                    </CardHeader>
                    <CardContent>
                         <div className="border rounded-lg max-h-[60vh] overflow-y-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Fecha</TableHead>
                                        <TableHead>Admin</TableHead>
                                        <TableHead>Método</TableHead>
                                        <TableHead>Imagen</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {history.length > 0 ? (
                                        history.map((log) => (
                                            <TableRow key={log.id}>
                                                <TableCell className="text-xs">{log.timestamp.toLocaleString('es-CO')}</TableCell>
                                                <TableCell className="text-xs">{log.updatedBy.phoneNumber}</TableCell>
                                                <TableCell className="text-xs">{log.method}</TableCell>
                                                <TableCell>
                                                    <Image src={log.url} alt="QR Histórico" width={40} height={40} className="rounded-md" />
                                                </TableCell>
                                            </TableRow>
                                        ))
                                    ) : (
                                        <TableRow>
                                            <TableCell colSpan={4} className="text-center text-muted-foreground py-8">
                                                No hay historial de cambios.
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </CardContent>
                </Card>
            </div>
        </main>
    );
}

export default QrUploadPage;


    
    
