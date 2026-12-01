<?php

declare(strict_types=1);

namespace App\Console\Commands;

use App\Models\User;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rules\Password;
use Isa\Companies\Application\CreateCompany\CreateCompanyCommand as NewCompany;
use Isa\Companies\Application\CreateCompany\CreateCompanyHandler;
use Isa\Shared\Infrastructure\Auth\Role;
use Isa\Shared\Infrastructure\Tenancy\RequestTenantContext;

/**
 * Crea una empresa real con su administrador, para producción (sin datos demo).
 * Uso: php artisan isa:crear-empresa "Mi Empresa" --nit=900123456-7 --admin-nombre="Ana" --admin-email=ana@miempresa.com
 */
final class CreateCompanyCommand extends Command
{
    protected $signature = 'isa:crear-empresa
        {nombre : Nombre de la empresa}
        {--nit= : NIT (opcional)}
        {--admin-nombre= : Nombre del administrador}
        {--admin-email= : Correo del administrador (será su usuario)}
        {--clave= : Contraseña (si no se indica, se pide por pantalla sin mostrarla)}';

    protected $description = 'Crea una empresa y su administrador (para producción, sin datos de demostración)';

    public function handle(CreateCompanyHandler $create, RequestTenantContext $tenant): int
    {
        $name = (string) ($this->option('admin-nombre') ?: $this->ask('Nombre del administrador'));
        $email = (string) ($this->option('admin-email') ?: $this->ask('Correo del administrador'));
        $password = (string) ($this->option('clave') ?: $this->secret('Contraseña (mín. 8, con letras y números)'));

        $validator = Validator::make(
            ['name' => $name, 'email' => $email, 'password' => $password],
            [
                'name' => ['required', 'string', 'max:120'],
                'email' => ['required', 'email', 'max:190', 'unique:users,email'],
                'password' => ['required', 'string', 'max:100', Password::min(8)->letters()->numbers()],
            ],
            [],
            ['name' => 'nombre', 'email' => 'correo', 'password' => 'contraseña'],
        );
        if ($validator->fails()) {
            foreach ($validator->errors()->all() as $error) {
                $this->error($error);
            }

            return self::FAILURE;
        }

        $companyId = $create(new NewCompany(name: (string) $this->argument('nombre'), taxId: $this->option('nit') ?: null));
        $tenant->set($companyId);

        User::query()->create([
            'name' => $name,
            'email' => $email,
            'password' => $password,
            'role' => Role::CompanyAdmin,
            'company_id' => $companyId->value(),
            'active' => true,
        ])->forceFill(['email_verified_at' => now()])->save();

        $this->info("Empresa «{$this->argument('nombre')}» creada. Administrador: {$email}");

        return self::SUCCESS;
    }
}
