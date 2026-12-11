import {
  Column,
  CreateDateColumn,
  Entity,
  OneToMany,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import type { UserAllergy } from './user-allergy.entity';
import type { UserProfile } from './user-profile.entity';
import type { UserSetting } from './user-setting.entity';
import type { UserFoodPreference } from './user-food-preference.entity';

export enum AuthProvider {
  LOCAL = 'LOCAL',
  GOOGLE = 'GOOGLE',
}

export enum UserRole {
  USER = 'USER',
  ADMIN = 'ADMIN',
}

@Entity('users')
export class User {
  @Column({ type: 'int', default: 0 })
  token_version!: number;

  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ unique: true })
  email!: string;

  @Column({ nullable: true })
  password_hash!: string;

  @Column({ type: 'enum', enum: AuthProvider, default: AuthProvider.LOCAL })
  auth_provider!: AuthProvider;

  @Column({ type: 'varchar', nullable: true })
  device_token!: string | null;

  @Column({ default: 'ACTIVE' })
  status!: string;

  @Column({ type: 'varchar', length: 10, default: UserRole.USER })
  role!: UserRole;

  @OneToOne('UserProfile', 'user', { cascade: true })
  profile!: UserProfile;

  @OneToOne('UserSetting', 'user', { cascade: true })
  setting!: UserSetting;

  @OneToMany('UserAllergy', 'user', { cascade: true })
  allergies!: UserAllergy[];

  @OneToMany('UserFoodPreference', 'user', { cascade: true })
  food_preferences!: UserFoodPreference[];

  @CreateDateColumn()
  created_at!: Date;

  @UpdateDateColumn()
  updated_at!: Date;
}
