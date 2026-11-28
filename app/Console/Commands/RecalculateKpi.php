<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;

class RecalculateKpi extends Command
{
    protected $signature = 'kpi:recalculate 
                            {--bulan= : Bulan format Y-m (misal 2026-07)} 
                            {--all : Hitung ulang seluruh bulan dalam semester aktif} 
                            {--force : Timpa data yang sudah ada (default: true)}
                            {--guru= : ID Guru tertentu}';

    protected $description = 'Hitung ulang (recalculate) KPI Guru dan Tata Usaha untuk perbaikan data kehadiran/jurnal';

    public function handle(): int
    {
        $bulan  = $this->option('bulan');
        $all    = (bool) $this->option('all');
        $force  = $this->option('force') !== null ? (bool) $this->option('force') : true;
        $guruId = $this->option('guru');

        $params = [
            '--force' => $force,
        ];

        if ($all) {
            $params['--all'] = true;
        } elseif ($bulan) {
            $params['--bulan'] = $bulan;
        } else {
            // Default jika tidak spesifik adalah --all agar seluruh semester diperbaiki
            $params['--all'] = true;
        }

        if ($guruId) {
            $params['--guru'] = $guruId;
        }

        $this->info('Menjalankan perbaikan perhitungan KPI...');
        return $this->call(HitungKpiBulanan::class, $params);
    }
}
