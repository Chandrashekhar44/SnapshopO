declare global {
  namespace Express {
    interface Request {
      user?: {
        id: number;
        username: string;
        email: string;
        role: string;
        profileImage?: string | null;
        address?: string;
        category?: string;
        latitude?: number | null;
        longitude?: number | null;
        createdAt?: Date;
      };
    }
  }
}

export {};