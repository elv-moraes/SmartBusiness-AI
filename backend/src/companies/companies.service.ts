import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateCompanyDto } from './dto/update-company.dto';

@Injectable()
export class CompaniesService {
  constructor(private readonly prisma: PrismaService) {}

  findOne(companyId: string) {
    return this.prisma.withCompanyContext(companyId, async (tx) => {
      const company = await tx.company.findUnique({ where: { id: companyId } });
      if (!company) throw new NotFoundException('Empresa não encontrada.');
      return company;
    });
  }

  async update(companyId: string, dto: UpdateCompanyDto) {
    try {
      return await this.prisma.withCompanyContext(companyId, (tx) =>
        tx.company.update({
          where: { id: companyId },
          data: {
            name: dto.name,
            document: dto.document,
            email: dto.email,
            phone: dto.phone,
          },
        }),
      );
    } catch (error: unknown) {
      if (typeof error === 'object' && error !== null && 'code' in error) {
        if (error.code === 'P2025') {
          throw new NotFoundException('Empresa não encontrada.');
        }
        // Document is the only editable unique field on a company.
        if (error.code === 'P2002' && dto.document != null) {
          throw new ConflictException(
            'Já existe uma empresa cadastrada com este documento.',
          );
        }
      }
      throw error;
    }
  }
}
