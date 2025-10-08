
'use client'

import React, { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { doc, onSnapshot, updateDoc, collection, runTransaction, addDoc, serverTimestamp, query, writeBatch, Timestamp, orderBy } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { useRouter, usePathname } from 'next/navigation';
import type { User, Transaction, PurchasedTechnologyPlatform } from '@/lib/types';
import { createTransaction } from '@/services/transactionService';

interface AuthContextType {
    user: User | null;
    firebaseUser: FirebaseUser | null;
    loading: boolean;
    updateUser: (data: Partial<User>) => Promise<void>;
    purchasedTechnologyPlatforms: PurchasedTechnologyPlatform[];
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
    const [user, setUser] = useState<User | null>(null);
    const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
    const [loading, setLoading] = useState(true);
    const [purchasedTechnologyPlatforms, setPurchasedTechnologyPlatforms] = useState<PurchasedTechnologyPlatform[]>([]);
    const router = useRouter();
    const pathname = usePathname();

    const handleRedirect = useCallback((currentUser: User | null) => {
        const isAuthRoute = pathname === '/';
        const isAdminRoute = pathname.startsWith('/admin');
        const isDashboardRoute = pathname.startsWith('/dashboard');

        if (currentUser) {
            if (isAuthRoute) {
                router.push((currentUser.role === 'superadmin' || currentUser.role === 'admin') ? '/admin' : '/dashboard');
            } else if (isAdminRoute && !(currentUser.role === 'superadmin' || currentUser.role === 'admin')) {
                router.push('/dashboard');
                return false; // Indicate that we should stop processing for this user
            }
        } else {
            if (isAdminRoute || isDashboardRoute) {
               router.push('/');
           }
        }
        return true; // Indicate that we can proceed
    }, [router, pathname]);


     useEffect(() => {
        const processPlatformYields = async () => {
            if (!user || loading) return;

            const userDocRef = doc(db, "users", user.id);
            const batch = writeBatch(db);
            let totalYield = 0;
            const transactionsToAdd: Omit<Transaction, 'id'>[] = [];

            for (const platform of purchasedTechnologyPlatforms) {
                if (platform.status !== 'Activo') {
                    continue;
                }

                const now = new Date();
                const purchaseDate = new Date(platform.purchaseDate);
                const expirationDate = new Date(new Date(purchaseDate).setDate(purchaseDate.getDate() + platform.durationDays));
                
                let lastYieldDate = platform.lastYieldDate ? new Date(platform.lastYieldDate) : purchaseDate;

                // Loop to calculate pending yields day by day
                while (true) {
                    const nextYieldDate = new Date(lastYieldDate.getTime() + 24 * 60 * 60 * 1000);

                    if (nextYieldDate > now) {
                        break; // No more yields to process for now
                    }
                     if (nextYieldDate > expirationDate) {
                        // Platform has expired, check if we need to mark it as completed
                        const platformRef = doc(db, `users/${user.id}/purchasedTechnologyPlatforms`, platform.id);
                        batch.update(platformRef, { status: 'Completado' });
                        break; 
                    }

                    // A 24-hour cycle has passed, process yield
                    const dailyYieldAmount = platform.price * (platform.dailyYield / 100);
                    totalYield += dailyYieldAmount;
                    
                    transactionsToAdd.push({
                        userId: user.id,
                        type: 'credit',
                        amount: dailyYieldAmount,
                        description: `Rendimiento diario: ${platform.name}`,
                        date: nextYieldDate, 
                    });

                    lastYieldDate = nextYieldDate;
                    const platformRef = doc(db, `users/${user.id}/purchasedTechnologyPlatforms`, platform.id);
                    batch.update(platformRef, { lastYieldDate: Timestamp.fromDate(lastYieldDate) });
                }
                 // Final check for expiration after loop
                if (now >= expirationDate) {
                    const platformRef = doc(db, `users/${user.id}/purchasedTechnologyPlatforms`, platform.id);
                    batch.update(platformRef, { status: 'Completado' });
                }
            }

            if (totalYield > 0) {
                try {
                    // Update balance in the same batch
                    const newBalance = user.balance + totalYield;
                    batch.update(userDocRef, { 
                        balance: newBalance,
                        version: (user.version || 0) + 1
                    });
                    
                    // Commit platform updates and balance update
                    await batch.commit();

                    // Create transaction documents separately after batch commit
                    for(const trans of transactionsToAdd) {
                        await createTransaction(trans);
                    }

                } catch (error) {
                    console.error("Error processing platform yields:", error);
                }
            }
        };

        if (user && purchasedTechnologyPlatforms.length > 0 && !loading) {
            processPlatformYields();
        }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user, purchasedTechnologyPlatforms, loading]);


    useEffect(() => {
        const unsubscribeAuth = onAuthStateChanged(auth, (fbUser) => {
            setFirebaseUser(fbUser);
            setLoading(true);

            if (fbUser) {
                const userDocRef = doc(db, 'users', fbUser.uid);
                const unsubUser = onSnapshot(userDocRef, (doc) => {
                    if (doc.exists()) {
                        const userData = { id: doc.id, ...doc.data() } as User;
                        const canProceed = handleRedirect(userData);
                        if (canProceed) {
                            setUser(userData);
                        } else {
                            setUser(null); // Prevent data from leaking to unauthorized components
                        }
                    } else {
                        setUser(null);
                        handleRedirect(null); 
                    }
                    // setLoading(false) is now after platforms are loaded
                });

                const platformsQuery = query(collection(db, 'users', fbUser.uid, 'purchasedTechnologyPlatforms'), orderBy('purchaseDate', 'desc'));
                const unsubPlatforms = onSnapshot(platformsQuery, (snapshot) => {
                    const userPlatforms = snapshot.docs.map(doc => {
                        const data = doc.data();
                        return {
                            ...data,
                            id: doc.id,
                            purchaseDate: (data.purchaseDate as Timestamp).toDate(),
                            lastYieldDate: data.lastYieldDate ? (data.lastYieldDate as Timestamp).toDate() : undefined
                        } as PurchasedTechnologyPlatform;
                    });
                    setPurchasedTechnologyPlatforms(userPlatforms);
                    setLoading(false); // Set loading to false after user and platforms are loaded
                });
                
                return () => {
                    unsubUser();
                    unsubPlatforms();
                };

            } else {
                setUser(null);
                setFirebaseUser(null);
                setPurchasedTechnologyPlatforms([]);
                setLoading(false);
                handleRedirect(null);
            }
        });

        return () => {
            unsubscribeAuth();
        };
    }, [handleRedirect]);

    const updateUser = useCallback(async (data: Partial<User>) => {
        if (!firebaseUser) throw new Error("No user is signed in to update.");
        const userDocRef = doc(db, 'users', firebaseUser.uid);
        await updateDoc(userDocRef, data);
    }, [firebaseUser]);


    const value = { user, firebaseUser, loading, updateUser, purchasedTechnologyPlatforms };

    return (
        <AuthContext.Provider value={value}>
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (context === undefined) {
        throw new Error('useAuth must be used within an AuthProvider');
    }
    return context;
};
